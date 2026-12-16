"""Groq dual-model evaluator (openai/gpt-oss-120b -> qwen/qwen3-32b) at temperature=0."""

from __future__ import annotations

import json
from typing import Any

from groq import Groq

from backend.config import Settings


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
        client = Groq(api_key=self.settings.groq_api_key, timeout=self.settings.groq_timeout_secs)
        last_err: Exception | None = None
        for model_name in (self.settings.groq_primary_model, self.settings.groq_fallback_model):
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
                continue
        raise RuntimeError(f"Groq primary & fallback failed: {last_err}")

    def evaluate_memory_off(self, shipment: dict[str, Any]) -> dict[str, Any]:
        """Stateless evaluation using ONLY incoming lot inspection fields (zero memory, zero SCAR/policy context)."""
        system_prompt = (
            "You are a stateless incoming quality inspector. Evaluate ONLY the supplied routine inspection JSON. "
            "Do NOT invent external history. Respond strictly as JSON with keys: "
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
            try:
                out = self._call_groq(system_prompt, stateless_input)
                verdict = str(out.get("verdict", "REVIEW")).upper()
                if verdict not in ("RELEASE", "REVIEW", "HOLD"):
                    verdict = "REVIEW"
                return {
                    "raw_verdict": verdict,
                    "verdict": verdict,
                    "reason": out.get("reason", "Routine inspection evaluated without historical memory."),
                    "model_used": out.get("model_used"),
                    "degraded": False,
                    "raw_json": out,
                }
            except Exception as exc:
                # Even on timeout in OFF mode, surface degraded flag transparently
                return {
                    "raw_verdict": "REVIEW",
                    "verdict": "REVIEW",
                    "reason": f"Groq unavailable ({exc}); safe REVIEW fallback.",
                    "model_used": "fallback-safe-review",
                    "degraded": True,
                    "raw_json": {"error": str(exc)},
                }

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
            "Provide a concise 1-sentence summary focused only on blocking SCARs or active rules."
            if depth == "light"
            else (
                "Perform a deep forensic audit: explain root causes, multi-hop corporate ownership, sensor anomalies, "
                "financial exposure, policy supersession, and recommended corrective tests in clear plain English."
                if depth == "deep"
                else "Provide a clear 2-sentence explanation citing the resolved factory, SCARs, sensor drift, and active policy."
            )
        )
        system_prompt = (
            "You are ScarTrace, an autonomous semiconductor supply-chain quality intelligence agent. "
            "Evaluate the incoming shipment alongside its resolved 3-hop supplier graph, Hindsight recalled SCARs, "
            "real SECOM wafer sensor drift Z-scores, and active engineering policies. "
            "Never approve RELEASE if a verified SCAR exists on the resolved line without required extended screening, "
            f"or if SECOM drift is HIGH. {depth_instruction} Respond strictly as JSON with keys: "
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

        if self.is_configured:
            try:
                out = self._call_groq(system_prompt, payload)
                verdict = str(out.get("verdict", "REVIEW")).upper()
                if verdict not in ("RELEASE", "REVIEW", "HOLD"):
                    verdict = "REVIEW"
                return {
                    "raw_verdict": verdict,
                    "reason": out.get("reason", "Evaluated with Hindsight memory and SECOM drift."),
                    "model_used": out.get("model_used"),
                    "degraded": memory_unavailable,
                    "raw_json": out,
                }
            except Exception as exc:
                return {
                    "raw_verdict": "REVIEW",
                    "reason": f"Groq primary & fallback unavailable ({exc}); safe REVIEW enforced.",
                    "model_used": "fallback-safe-review",
                    "degraded": True,
                    "raw_json": {"error": str(exc)},
                }

        # Deterministic calibrated synthesis when Groq key is not configured yet
        incidents = graph_context.get("incidents", [])
        ext_ok = str(shipment.get("extended_screen_status", "")).upper() == "PASS"
        if policy_gate["gate_verdict"] == "HOLD":
            verdict = "HOLD"
            reason = (
                f"Resolved { ' -> '.join(graph_context.get('hop_path', [])) }. "
                f"Active policy {(policy_gate['active_policy'] or {}).get('id')} requires "
                f"{', '.join(policy_gate['missing_required_tests'])} (currently {shipment.get('extended_screen_status')})."
            )
        elif incidents and not ext_ok:
            verdict = "REVIEW"
            reason = (
                f"Recalled {len(incidents)} verified SCAR(s) ({', '.join(i['id'] for i in incidents)}) "
                f"with SECOM drift {secom_context.get('drift_level')} (max |Z|={secom_context.get('max_abs_zscore')}); "
                f"extended screen is {shipment.get('extended_screen_status')}."
            )
        elif secom_context.get("drift_level") == "HIGH" and not ext_ok:
            verdict = "REVIEW"
            reason = f"High SECOM sensor drift (max |Z|={secom_context.get('max_abs_zscore')}) without verified extended screen."
        else:
            verdict = "RELEASE"
            reason = "No active SCAR exposure, nominal SECOM drift, and all active engineering policy gates satisfied."

        return {
            "raw_verdict": verdict,
            "reason": reason,
            "model_used": "deterministic-evidence-synthesizer (GROQ_API_KEY unset)",
            "degraded": memory_unavailable,
            "raw_json": {"mode": "deterministic_evidence", "memory_status": memory_context.get("status")},
        }
