"""5-Agent Band AI Desktop Mesh orchestrator with room state locking and Delete-Test compliance."""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Any

from backend.config import Settings
from backend.db import utc_now_iso

AGENT_ROSTER = [
    {
        "role": "IntakeAnalyst",
        "handle": "bhargavtanguturi2/intake-analyst",
        "scope": "scartrace-0179fbc8",
        "host_session": "intake-analyst",
        "responsibility": "CoC / lot extraction, SHA-256 input hashing, Memory Defense pre-scan",
    },
    {
        "role": "TelemetryAuditor",
        "handle": "bhargavtanguturi2/telemetry-auditor",
        "scope": "scartrace-telemetry",
        "host_session": "telemetry-auditor",
        "responsibility": "Real-time UCI SECOM Z-score drift & wafer anomaly scoring",
    },
    {
        "role": "MemoryInvestigator",
        "handle": "bhargavtanguturi2/memory-investigator",
        "scope": "scartrace-memory",
        "host_session": "memory-investigator",
        "responsibility": "Hindsight 3-hop corporate alias graph & verified SCAR recall",
    },
    {
        "role": "PolicyGatekeeper",
        "handle": "bhargavtanguturi2/policy-gatekeeper",
        "scope": "scartrace-policy",
        "host_session": "policy-gatekeeper",
        "responsibility": "Deterministic temporal policy gate & superseded-rule enforcement",
    },
    {
        "role": "QualityReviewer",
        "handle": "bhargavtanguturi2/quality-reviewer",
        "scope": "scartrace-reviewer",
        "host_session": "quality-reviewer",
        "responsibility": "Final gated verdict & Q-learning supplementary action ranking",
    },
]

_ROOM_LOCK = threading.Lock()


class BandUnavailableError(RuntimeError):
    """Raised when Band Desktop daemon or CLI is missing/stopped (Delete Test compliance)."""


class BandMeshOrchestrator:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def _run_band(self, args: list[str], timeout: float = 10.0) -> subprocess.CompletedProcess[str]:
        band_bin = self.settings.band_bin
        if not Path(band_bin).exists():
            raise BandUnavailableError(f"Band binary not found at {band_bin}. Band Desktop is required.")
        try:
            return subprocess.run(
                [band_bin, *args],
                capture_output=True,
                text=True,
                timeout=timeout,
            )
        except Exception as exc:
            raise BandUnavailableError(f"Band CLI execution failed: {exc}") from exc

    def check_health(self) -> dict[str, Any]:
        try:
            doc = self._run_band(["doctor"], timeout=8.0)
            lst = self._run_band(["list"], timeout=8.0)
        except BandUnavailableError as exc:
            return {
                "available": False,
                "status": "BAND_UNAVAILABLE",
                "error": str(exc),
                "room_id": self.settings.band_room_id,
                "agents": [],
            }

        daemon_ok = "daemon reachable" in doc.stdout
        if doc.returncode != 0 or not daemon_ok:
            return {
                "available": False,
                "status": "BAND_UNAVAILABLE",
                "error": (doc.stderr or doc.stdout or "Band daemon unreachable").strip(),
                "room_id": self.settings.band_room_id,
                "agents": [],
            }

        connected_map: dict[str, str] = {}
        for line in lst.stdout.splitlines():
            for agent in AGENT_ROSTER:
                if agent["handle"] in line:
                    connected_map[agent["handle"]] = line.strip()

        agents = []
        for agent in AGENT_ROSTER:
            raw_line = connected_map.get(agent["handle"], "")
            agents.append(
                {
                    **agent,
                    "connected": "Connected" in raw_line,
                    "running": "running=true" in raw_line,
                    "status_line": raw_line or "not_registered",
                }
            )

        return {
            "available": True,
            "status": "CONNECTED",
            "room_id": self.settings.band_room_id,
            "agents": agents,
            "doctor_summary": [ln.strip() for ln in doc.stdout.splitlines() if "[ok]" in ln][:5],
        }

    def ensure_agents_bound(self) -> None:
        """Verify each owned Band agent worker is running (restarting if stopped)."""
        lst = self._run_band(["list"], timeout=8.0)
        for agent in AGENT_ROSTER:
            if f"{agent['handle']}" not in lst.stdout or "running=true" not in lst.stdout:
                self._run_band(["restart", "--as", agent["handle"]], timeout=8.0)

    def _send_as(self, handle: str, body: str) -> dict[str, Any]:
        room_id = self.settings.band_room_id
        proc = self._run_band(["send", "--as", handle, room_id, body], timeout=12.0)
        return {
            "handle": handle,
            "ok": proc.returncode == 0,
            "stdout": proc.stdout.strip(),
            "stderr": proc.stderr.strip(),
        }

    def get_room_messages(self, limit: int = 15) -> dict[str, Any]:
        health = self.check_health()
        if not health["available"]:
            return {"status": "BAND_UNAVAILABLE", "messages": [], "error": health.get("error")}
        proc = self._run_band(["room", "messages", self.settings.band_room_id], timeout=8.0)
        lines = [ln for ln in proc.stdout.splitlines() if ln.strip()]
        return {
            "status": "CONNECTED" if proc.returncode == 0 else "ERROR",
            "room_id": self.settings.band_room_id,
            "messages": lines[-limit:],
        }

    def run_5agent_handoff(self, comparison_result: dict[str, Any], *, live_dispatch: bool = True) -> dict[str, Any]:
        """Execute structured 5-agent @mention handoffs inside the shared Band room with room state locking."""
        shipment = comparison_result["shipment"]
        secom = comparison_result["secom_context"]
        on_res = comparison_result["on_result"]
        lot_id = shipment["lot_id"]
        input_hash_short = comparison_result["input_hash"][:12]

        scars = [e for e in on_res.get("evidence", []) if e.get("kind") == "SCAR"]
        hop_clean = " -> ".join(h.split(": ", 1)[-1] for h in on_res.get("hop_path", [])[:3]) or shipment["supplier"]
        max_spike = float(secom.get("max_abs_zscore") or 0.0)
        drift_level = secom.get("drift_level", "NOMINAL")
        sensor_plain = (
            f"UNSAFE SPIKES ({max_spike:.1f}x above normal; safe limit is 2.0x)"
            if drift_level == "HIGH"
            else (
                f"SLIGHTLY ELEVATED ({max_spike:.1f}x normal)"
                if drift_level == "MODERATE"
                else f"NORMAL ({max_spike:.1f}x, well within the 2.0x safe limit)"
            )
        )
        missing_list = [t.replace("_", " ") for t in on_res.get("missing_required_tests", [])]
        active_pol = on_res.get("active_policy") or {}
        sup_pol = on_res.get("superseded_policy") or {}
        redaction_count = len(on_res.get("redactions", []))
        ext_plain = str(shipment.get("extended_screen_status", "NOT_PERFORMED")).replace("_", " ").lower()

        steps = [
            {
                "step": 1,
                "agent": "@IntakeAnalyst",
                "handle": "bhargavtanguturi2/intake-analyst",
                "target_mention": "@bhargavtanguturi2/telemetry-auditor",
                "state": "INTAKE_VERIFIED",
                "summary": (
                    f"Read Lot {lot_id} ({shipment['qty']:,} units of {shipment['part']} from {shipment['supplier']}). "
                    f"Extended heat test status: {ext_plain}."
                    + (f" Auto-hid {redaction_count} private item(s)." if redaction_count else "")
                ),
                "payload": {
                    "lot_id": lot_id,
                    "report_id": shipment["report_id"],
                    "supplier": shipment["supplier"],
                    "part": shipment["part"],
                    "qty": shipment["qty"],
                    "input_hash": input_hash_short,
                    "redactions": redaction_count,
                },
            },
            {
                "step": 2,
                "agent": "@TelemetryAuditor",
                "handle": "bhargavtanguturi2/telemetry-auditor",
                "target_mention": "@bhargavtanguturi2/memory-investigator",
                "state": "TELEMETRY_SCORED",
                "summary": (
                    f"Checked factory sensor batch {secom.get('secom_ref_id') or 'NOMINAL'}: {sensor_plain}."
                ),
                "payload": {
                    "lot_id": lot_id,
                    "secom_ref_id": secom.get("secom_ref_id"),
                    "wafer_label": secom.get("wafer_label"),
                    "rms_zscore": secom.get("rms_zscore"),
                    "max_abs_zscore": max_spike,
                    "drift_level": drift_level,
                },
            },
            {
                "step": 3,
                "agent": "@MemoryInvestigator",
                "handle": "bhargavtanguturi2/memory-investigator",
                "target_mention": "@bhargavtanguturi2/policy-gatekeeper",
                "state": "MEMORY_RESOLVED",
                "summary": (
                    f"Traced {hop_clean}. "
                    + (
                        f"Found {len(scars)} past defect report(s): {', '.join(e['id'] for e in scars)}."
                        if scars
                        else "Found zero past defect reports on this factory line."
                    )
                ),
                "payload": {
                    "lot_id": lot_id,
                    "memory_status": on_res.get("memory_status"),
                    "hop_path": on_res.get("hop_path", []),
                    "recalled_scars": [e["id"] for e in scars],
                },
            },
            {
                "step": 4,
                "agent": "@PolicyGatekeeper",
                "handle": "bhargavtanguturi2/policy-gatekeeper",
                "target_mention": "@bhargavtanguturi2/quality-reviewer",
                "state": "POLICY_GATED",
                "summary": (
                    (
                        "Blocked: extended thermal stress test was marked FAILED."
                        if str(shipment.get("extended_screen_status", "")).upper() == "FAIL"
                        else f"Blocked by Rule {active_pol.get('id')}: requires {', '.join(missing_list)} before release."
                        if missing_list and active_pol
                        else (
                            f"Rule {active_pol.get('id')} satisfied."
                            if active_pol
                            else "No blocking safety rules apply to this factory line."
                        )
                    )
                    + (
                        f" Old expired Rule {sup_pol.get('id')} was ignored."
                        if sup_pol
                        else ""
                    )
                ),
                "payload": {
                    "lot_id": lot_id,
                    "gate_verdict": on_res.get("gate_verdict"),
                    "active_policy": active_pol.get("id"),
                    "superseded_policy": sup_pol.get("id"),
                    "missing_tests": on_res.get("missing_required_tests", []),
                },
            },
            {
                "step": 5,
                "agent": "@QualityReviewer",
                "handle": "bhargavtanguturi2/quality-reviewer",
                "target_mention": "@bhargavtanguturi2/intake-analyst",
                "state": "FINAL_DECISION_POSTED",
                "summary": (
                    f"{'Blocked (Hold)' if on_res.get('gate_verdict') == 'HOLD' else ('Needs Review' if on_res.get('gate_verdict') == 'REVIEW' else 'Approved (Release)')}: {on_res.get('reason')}"
                ),
                "payload": {
                    "decision_id": on_res.get("decision_id"),
                    "lot_id": lot_id,
                    "memory_off_verdict": comparison_result["off_result"]["verdict"],
                    "memory_on_verdict": on_res.get("gate_verdict"),
                    "top_strategy": (on_res.get("strategies") or [{}])[0].get("strategy_id"),
                    "human_approval_required": True,
                },
            },
        ]

        final_verdict = on_res.get("gate_verdict", "REVIEW")
        explanation = on_res.get("reason") or "Evaluated across all 5 Band quality agents."

        if not live_dispatch:
            return {
                "band_status": "PREVIEW_ONLY",
                "room_id": self.settings.band_room_id,
                "locked": False,
                "final_verdict": final_verdict,
                "explanation": explanation,
                "handoffs": steps,
            }

        with _ROOM_LOCK:
            health = self.check_health()
            if not health["available"]:
                return {
                    "band_status": "BAND_UNAVAILABLE",
                    "room_id": self.settings.band_room_id,
                    "error": health.get("error"),
                    "final_verdict": final_verdict,
                    "explanation": explanation,
                    "handoffs": steps,
                }

            self.ensure_agents_bound()
            dispatched: list[dict[str, Any]] = []
            for st in steps:
                msg = (
                    f"{st['target_mention']} [{st['state']}] "
                    f"ScarTrace Handshake {st['step']}/5 ({st['agent']}): "
                    f"{json.dumps(st['payload'])}"
                )
                res = self._send_as(st["handle"], msg)
                dispatched.append(
                    {
                        **st,
                        "timestamp": utc_now_iso(),
                        "dispatched": res["ok"],
                        "band_response": res["stdout"] or res["stderr"],
                    }
                )

            all_ok = all(d["dispatched"] for d in dispatched)
            return {
                "band_status": "LIVE_SYNCED" if all_ok else "PARTIAL_OR_LOCKED",
                "room_id": self.settings.band_room_id,
                "locked": True,
                "final_verdict": final_verdict,
                "explanation": explanation,
                "handoffs": dispatched,
            }
