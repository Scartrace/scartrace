"""Groq multi-model evaluator (openai/gpt-oss-120b -> openai/gpt-oss-20b -> qwen/qwen3.8-27b) at temperature=0."""

from __future__ import annotations

import hashlib
import json
import threading
import time
from typing import Any

from groq import Groq

from backend.config import Settings

_LLM_LOCK = threading.Lock()
_CLIENT_POOL: dict[tuple[str, float], Groq] = {}
_MODEL_COOLDOWN: dict[str, float] = {}  # model_name -> monotonic timestamp until which to skip
_LLM_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_LLM_INFLIGHT: dict[str, threading.Event] = {}
_GROQ_SEM = threading.BoundedSemaphore(16)


def _get_groq_client(api_key: str, timeout: float) -> Groq:
    effective_timeout = min(max(timeout, 2.0), 6.0)
    key = (api_key, effective_timeout)
    with _LLM_LOCK:
        client = _CLIENT_POOL.get(key)
        if client is None:
            client = Groq(api_key=api_key, timeout=effective_timeout)
            _CLIENT_POOL[key] = client
        return client


def _cache_key(prefix: str, payload: dict[str, Any]) -> str:
    raw = json.dumps(payload, sort_keys=True, default=str).encode("utf-8")
    return f"{prefix}:{hashlib.sha256(raw).hexdigest()}"


class DualModelEvaluator:
    """Evaluates shipment payloads in Memory OFF and Memory ON modes using Groq structured JSON."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    @property
    def is_configured(self) -> bool:
        return bool(self.settings.groq_api_key.strip())

    def _call_groq(self, system_prompt: str, user_payload: dict[str, Any]) -> dict[str, Any]:
        if not self.is_configured:
            raise RuntimeError("GROQ_API_KEY not configured")
        client = _get_groq_client(self.settings.groq_api_key, self.settings.groq_timeout_secs)
        last_err: Exception | None = None
        candidates: list[str] = []
        now = time.monotonic()
        for m in (
            self.settings.groq_primary_model,
            self.settings.groq_fallback_model,
            "openai/gpt-oss-20b",
            "qwen/qwen3.8-27b",
        ):
            if m and m not in candidates:
                with _LLM_LOCK:
                    until = _MODEL_COOLDOWN.get(m, 0.0)
                if now >= until:
                    candidates.append(m)
        if not candidates:
            raise RuntimeError("All Groq models temporarily in rate-limit cooldown")

        if not _GROQ_SEM.acquire(timeout=1.5):
            raise RuntimeError("Groq concurrency budget saturated")
        try:
            for model_name in candidates:
                try:
                    resp = client.chat.completions.create(
                        model=model_name,
                        temperature=0,
                        response_format={"type": "json_object"},
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": json.dumps(user_payload)},
                        ],
                    )
                    content = resp.choices[0].message.content or "{}"
                    parsed = json.loads(content)
                    parsed["model_used"] = model_name
                    return parsed
                except Exception as exc:
                    last_err = exc
                    msg = str(exc)
                    if "429" in msg or "404" in msg or "rate_limit" in msg or "model_not_found" in msg:
                        with _LLM_LOCK:
                            _MODEL_COOLDOWN[model_name] = time.monotonic() + 90.0
                    continue
        finally:
            _GROQ_SEM.release()
        raise RuntimeError(f"Groq primary & fallback failed: {last_err}")

    def evaluate_memory_off(self, shipment: dict[str, Any]) -> dict[str, Any]:
        """Stateless evaluation using ONLY incoming lot inspection fields (zero memory, zero SCAR/policy context)."""
        system_prompt = (
            "You are a standard incoming quality inspector with NO access to supplier history. "
            "Evaluate ONLY the supplied routine inspection checks. Write your 'reason' in 1 simple, clear plain-English sentence "
            "that anyone on the team can understand without technical jargon. Respond strictly as JSON with keys: "
            "verdict ('RELEASE' | 'REVIEW' | 'HOLD'), confidence (0..1), reason (string)."
        )
        stateless_input = {
            "report_id": shipment["report_id"],
            "lot_id": shipment["lot_id"],
            "supplier": shipment["supplier"],
            "part": shipment["part"],
            "part_family": shipment.get("part_family"),
            "qty": shipment["qty"],
            "routine_tests": shipment.get("routine_tests", {}),
        }
        if self.is_configured:
            ck = _cache_key(f"off:{hash(self.settings.groq_api_key)}", stateless_input)
            now = time.monotonic()
            leader = False
            evt: threading.Event | None = None
            with _LLM_LOCK:
                cached = _LLM_CACHE.get(ck)
                if cached and (now - cached[0]) < 60.0:
                    return dict(cached[1])
                existing = _LLM_INFLIGHT.get(ck)
                if existing is not None:
                    evt = existing
                else:
                    leader = True
                    evt = threading.Event()
                    _LLM_INFLIGHT[ck] = evt
            if not leader and evt is not None:
                evt.wait(timeout=8.0)
                with _LLM_LOCK:
                    cached = _LLM_CACHE.get(ck)
                    if cached:
                        return dict(cached[1])
            try:
                out = self._call_groq(system_prompt, stateless_input)
                verdict = str(out.get("verdict", "REVIEW")).upper()
                if verdict not in ("RELEASE", "REVIEW", "HOLD"):
                    verdict = "REVIEW"
                res = {
                    "raw_verdict": verdict,
                    "verdict": verdict,
                    "reason": out.get("reason", "Routine inspection evaluated without historical memory."),
                    "model_used": out.get("model_used"),
                    "degraded": False,
                    "raw_json": out,
                }
                with _LLM_LOCK:
                    _LLM_CACHE[ck] = (time.monotonic(), res)
                return dict(res)
            except Exception as exc:
                routine_ok = all(str(v).upper() == "PASS" for v in shipment.get("routine_tests", {}).values())
                reason = (
                    "Routine visual and electrical checks on this shipment passed; marked for review because live AI summary is temporarily busy."
                    if routine_ok
                    else "One or more basic inspection checks failed on this shipment."
                )
                return {
                    "raw_verdict": "REVIEW" if routine_ok else "HOLD",
                    "verdict": "REVIEW" if routine_ok else "HOLD",
                    "reason": reason,
                    "model_used": "fallback-safe-review",
                    "degraded": True,
                    "raw_json": {"error": str(exc), "routine_ok": routine_ok},
                }
            finally:
                if leader:
                    with _LLM_LOCK:
                        done = _LLM_INFLIGHT.pop(ck, None)
                        if done is not None:
                            done.set()

        # When GROQ_API_KEY is not yet supplied, routine-pass stateless baseline returns RELEASE for clean routine tests
        routine_ok = all(str(v).upper() == "PASS" for v in shipment.get("routine_tests", {}).values())
        verdict = "RELEASE" if routine_ok else "HOLD"
        return {
            "raw_verdict": verdict,
            "verdict": verdict,
            "reason": (
                "Routine visual, electrical, dimensional, and solderability checks passed; "
                "no historical supplier memory consulted (stateless baseline)."
                if routine_ok
                else "One or more routine inspection checks failed."
            ),
            "model_used": "stateless-routine-evaluator (GROQ_API_KEY unset)",
            "degraded": True,
            "raw_json": {"mode": "stateless_baseline", "routine_ok": routine_ok},
        }

    def evaluate_memory_on(
        self,
        *,
        shipment: dict[str, Any],
        secom_context: dict[str, Any],
        graph_context: dict[str, Any],
        memory_context: dict[str, Any],
        policy_gate: dict[str, Any],
        depth: str = "normal",
    ) -> dict[str, Any]:
        """Memory-augmented evaluation; scales analytical depth ('light' | 'normal' | 'deep') and forces safe REVIEW on error."""
        memory_unavailable = memory_context.get("status") != "OK"

        ext_failed = str(shipment.get("extended_screen_status", "")).upper() == "FAIL"
        if ext_failed:
            return {
                "raw_verdict": "HOLD",
                "reason": (
                    f"Blocked for safety: the extended thermal stress test for Lot {shipment.get('lot_id')} "
                    f"from {shipment.get('supplier')} was marked FAILED."
                ),
                "model_used": "deterministic-safety-gate",
                "degraded": memory_unavailable,
                "raw_json": {"mode": "extended_screen_failed", "memory_status": memory_context.get("status")},
            }

        # If Hindsight failed/unavailable, never emit silent RELEASE
        if memory_unavailable and policy_gate["gate_verdict"] != "HOLD":
            return {
                "raw_verdict": "REVIEW",
                "reason": memory_context.get("error") or "Hindsight memory unavailable; escalating to human REVIEW.",
                "model_used": "safety-fallback-review",
                "degraded": True,
                "raw_json": {"memory_status": memory_context.get("status")},
            }

        depth_instruction = (
            "Write 1 short, plain-English sentence stating whether any blocking factory history or missing safety test was found."
            if depth == "light"
            else (
                "Write 2 to 3 clear, jargon-free sentences explaining who actually manufactured these parts, any matching past defect history or factory sensor warnings, and what action the team should take next."
                if depth == "deep"
                else "Write 1 to 2 simple plain-English sentences any non-technical reader can understand, citing the real factory, any past defect history, and whether a required safety test is missing."
            )
        )
        system_prompt = (
            "You are ScarTrace, a supply-chain quality assistant. "
            "Evaluate the incoming shipment using its resolved multi-hop supplier chain, recalled historical defect records, "
            "factory sensor checks, and active safety rules. "
            "Never approve RELEASE if a verified past failure exists on the resolved manufacturing line without required extended testing, "
            f"or if sensor readings show high unusual drift. {depth_instruction} Respond strictly as JSON with keys: "
            "verdict ('RELEASE' | 'REVIEW' | 'HOLD'), confidence (0..1), reason (string), cited_ids (array of strings)."
        )
        payload = {
            "shipment": {
                "report_id": shipment["report_id"],
                "lot_id": shipment["lot_id"],
                "supplier": shipment["supplier"],
                "part": shipment["part"],
                "part_family": shipment.get("part_family"),
                "qty": shipment["qty"],
                "routine_tests": shipment.get("routine_tests", {}),
                "extended_screen_status": shipment.get("extended_screen_status"),
            },
            "secom_drift": {
                "secom_ref_id": secom_context.get("secom_ref_id"),
                "wafer_label": secom_context.get("wafer_label"),
                "rms_zscore": secom_context.get("rms_zscore"),
                "max_abs_zscore": secom_context.get("max_abs_zscore"),
                "drift_level": secom_context.get("drift_level"),
            },
            "resolved_3hop_graph": {
                "hop_path": graph_context.get("hop_path", []),
                "incidents": [
                    {"id": i["id"], "failed_test": i["failed_test"], "root_cause": i["root_cause"]}
                    for i in graph_context.get("incidents", [])
                ],
            },
            "hindsight_recall": {
                "memories": [m.get("text") for m in memory_context.get("memories", [])[:6]],
                "reflection": memory_context.get("reflection"),
            },
            "policy_gate_preview": {
                "gate_verdict": policy_gate["gate_verdict"],
                "missing_required_tests": policy_gate["missing_required_tests"],
                "active_policy_id": (policy_gate["active_policy"] or {}).get("id"),
            },
        }

        groq_error: str | None = None
        if self.is_configured:
            ck_on = _cache_key(f"on:{depth}:{hash(self.settings.groq_api_key)}", payload)
            now = time.monotonic()
            leader_on = False
            evt_on: threading.Event | None = None
            with _LLM_LOCK:
                cached_on = _LLM_CACHE.get(ck_on)
                if cached_on and (now - cached_on[0]) < 60.0:
                    return dict(cached_on[1])
                existing_on = _LLM_INFLIGHT.get(ck_on)
                if existing_on is not None:
                    evt_on = existing_on
                else:
                    leader_on = True
                    evt_on = threading.Event()
                    _LLM_INFLIGHT[ck_on] = evt_on
            if not leader_on and evt_on is not None:
                evt_on.wait(timeout=8.0)
                with _LLM_LOCK:
                    cached_on = _LLM_CACHE.get(ck_on)
                    if cached_on:
                        return dict(cached_on[1])
            try:
                out = self._call_groq(system_prompt, payload)
                verdict = str(out.get("verdict", "REVIEW")).upper()
                if verdict not in ("RELEASE", "REVIEW", "HOLD"):
                    verdict = "REVIEW"
                res_on = {
                    "raw_verdict": verdict,
                    "reason": out.get("reason", "Evaluated with supplier history, safety rules, and factory sensor checks."),
                    "model_used": out.get("model_used"),
                    "degraded": memory_unavailable,
                    "raw_json": out,
                }
                with _LLM_LOCK:
                    _LLM_CACHE[ck_on] = (time.monotonic(), res_on)
                return dict(res_on)
            except Exception as exc:
                groq_error = str(exc)
            finally:
                if leader_on:
                    with _LLM_LOCK:
                        done_on = _LLM_INFLIGHT.pop(ck_on, None)
                        if done_on is not None:
                            done_on.set()

        # Clean plain-English synthesis when Groq key is unset or temporarily rate-limited
        incidents = graph_context.get("incidents", [])
        ext_status_up = str(shipment.get("extended_screen_status", "")).upper()
        ext_ok = ext_status_up == "PASS"
        chain = " → ".join(h.split(": ", 1)[1] if ": " in h else h for h in graph_context.get("hop_path", []))
        missing_tests = ", ".join(t.replace("_", " ") for t in policy_gate.get("missing_required_tests", []))
        if ext_status_up == "FAIL":
            verdict = "HOLD"
            reason = (
                f"Blocked for safety: the extended thermal stress test for Lot {shipment.get('lot_id')} "
                f"from {chain or shipment.get('supplier')} was marked FAILED."
            )
        elif policy_gate["gate_verdict"] == "HOLD":
            verdict = "HOLD"
            reason = (
                f"Blocked for safety: although the paperwork shows {shipment['supplier']}, the parts trace back through {chain}. "
                f"Active rule {(policy_gate['active_policy'] or {}).get('id')} requires {missing_tests or 'extended safety testing'}, "
                f"which was marked {str(shipment.get('extended_screen_status', 'NOT PERFORMED')).replace('_', ' ').lower()}."
            )
        elif incidents and not ext_ok:
            verdict = "REVIEW"
            reason = (
                f"Flagged for review: this factory line has {len(incidents)} past defect report(s) "
                f"({', '.join(i['id'] for i in incidents)}), and the extended safety check is not verified as passed."
            )
        elif secom_context.get("drift_level") == "HIGH" and not ext_ok:
            verdict = "REVIEW"
            reason = (
                "Flagged for review: factory sensor readings showed unusual spikes compared to normal baselines, "
                "and no extra stress test was performed."
            )
        else:
            verdict = "RELEASE"
            reason = (
                "Approved for release: no active factory warnings were found, sensor readings stayed within normal limits, "
                "and all required safety checks passed."
            )

        return {
            "raw_verdict": verdict,
            "reason": reason,
            "model_used": "fallback-evidence-synthesizer" if groq_error else "deterministic-evidence-synthesizer",
            "degraded": memory_unavailable or bool(groq_error),
            "raw_json": {
                "mode": "deterministic_evidence",
                "memory_status": memory_context.get("status"),
                **({"groq_fallback_note": groq_error} if groq_error else {}),
            },
        }
