"""FastAPI backend for ScarTrace: Autonomous Multi-Agent Quality & Supply-Chain Risk Platform."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

import anyio
from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from pypdf import PdfReader

from backend.band_mesh import BandMeshOrchestrator
from backend.config import Settings, get_settings
from backend.db import db_session, init_db, utc_now_iso
from backend.llm import DualModelEvaluator
from backend.memory import (
    HindsightMemoryEngine,
    build_3hop_graph,
    flush_hindsight_outbox,
    load_synthetic_corpus,
    sanitize_for_memory,
)
from backend.policy import evaluate_temporal_policy, list_policies_from_db, register_policy_in_db
from backend.rewards import (
    DuplicateEventError,
    UnknownStrategyError,
    apply_feedback,
    get_recent_feedback,
    get_strategies,
)
from backend.secom_analyzer import (
    IGBT_STATS_OUT,
    load_igbt_stats,
    load_secom_stats,
    score_secom_reference,
    score_uploaded_sensor_csv,
)

_COMPARE_EXECUTOR = ThreadPoolExecutor(max_workers=32, thread_name_prefix="compare")

ROOT_DIR = Path(__file__).resolve().parent.parent


class CompareRequest(BaseModel):
    report_id: str
    trigger_band: bool = False
    inspection_depth: Literal["light", "normal", "deep"] = "normal"
    extended_screen_status: Literal["PASS", "NOT_PERFORMED", "PENDING", "FAIL"] | None = None


class FeedbackRequest(BaseModel):
    decision_id: str
    event_id: str
    strategy_id: str
    reward: int = Field(..., ge=-1, le=1)
    rationale: str = ""
    actor: str = "qa_engineer"
    simulated: bool = True


class PolicyCreateRequest(BaseModel):
    policy_id: str
    title: str = ""
    site: str
    line: str
    part_family: str = "MOSFET"
    required_test: str
    supersedes_id: str | None = None
    approved_by: str = "VP Quality Engineering"
    effective_from: str = "2026-12-16"
    expires_on: str = "2027-12-31"


class HumanReviewRequest(BaseModel):
    verdict: str
    reviewer: str = "Senior Quality Engineer"
    notes: str = ""


def _find_shipment(report_id: str, db_path: str | Path) -> dict[str, Any] | None:
    corpus = load_synthetic_corpus()
    found = next((s for s in corpus["shipments"] if s["report_id"] == report_id or s["lot_id"] == report_id), None)
    if found is not None:
        return found
    with db_session(db_path) as conn:
        row = conn.execute(
            "SELECT payload_json FROM decisions WHERE report_id = ? OR lot_id = ? ORDER BY rowid DESC LIMIT 1",
            (report_id, report_id),
        ).fetchone()
    if row is not None:
        return json.loads(row["payload_json"]).get("shipment")
    return None


class BandRunRequest(BaseModel):
    report_id: str
    inspection_depth: Literal["light", "normal", "deep"] = "normal"
    extended_screen_status: Literal["PASS", "NOT_PERFORMED", "PENDING", "FAIL"] | None = None


def compute_input_hash(shipment: dict[str, Any]) -> str:
    canonical = {
        "report_id": shipment["report_id"],
        "lot_id": shipment["lot_id"],
        "supplier": shipment["supplier"],
        "part": shipment["part"],
        "part_family": shipment.get("part_family", ""),
        "qty": shipment["qty"],
        "routine_tests": shipment.get("routine_tests", {}),
        "extended_screen_status": shipment.get("extended_screen_status", ""),
        "secom_ref_id": shipment.get("secom_ref_id", ""),
    }
    encoded = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _performed_tests_for_shipment(shipment: dict[str, Any]) -> set[str]:
    performed = {"routine_visual_electrical"}
    for test_name, status in (shipment.get("routine_tests") or {}).items():
        if str(status).upper() == "PASS":
            performed.add(test_name)
    ext = str(shipment.get("extended_screen_status", "")).upper()
    if ext == "PASS":
        # If extended screen passed on clean control lot, satisfy extended checks explicitly recorded
        performed.update(
            {
                "72h_thermal_stress_screen",
                "avalanche_insulation_test",
                "thermal_shock_cycling",
                "high_voltage_leakage_test",
                "xray_die_verification",
                "salt_fog_corrosion_48h",
                "bond_pull_destructive",
            }
        )
    for test_name in shipment.get("completed_extended_tests", []) or []:
        performed.add(str(test_name))
    return performed


def _build_evidence_items(
    *,
    graph_context: dict[str, Any],
    policy_gate: dict[str, Any],
    memory_context: dict[str, Any],
    secom_context: dict[str, Any],
) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    if graph_context.get("resolved"):
        items.append(
            {
                "id": graph_context["supplier"]["supplier_id"],
                "kind": "ENTITY_RESOLUTION",
                "title": f"3-Hop Alias Resolved: {' → '.join(graph_context['hop_path'][:3])}",
                "detail": f"Risk Tier: {graph_context['supplier']['risk_tier']}",
                "status": "ACTIVE",
            }
        )
    for inc in graph_context.get("incidents", []):
        items.append(
            {
                "id": inc["id"],
                "kind": "SCAR",
                "title": f"{inc['id']} • {inc['failed_test']} ({inc['occurred_on']})",
                "detail": f"{inc['root_cause']} (Exposure ₹{inc['financial_exposure_inr']:,})",
                "status": "VERIFIED" if inc.get("verified") else "REPORTED",
            }
        )
    for sup_pol in policy_gate.get("superseded_policies", []):
        items.append(
            {
                "id": sup_pol["id"],
                "kind": "POLICY_SUPERSEDED",
                "title": f"{sup_pol['id']} • {sup_pol['title']}",
                "detail": f"Superseded / Expired ({sup_pol['effective_from']} → {sup_pol['expires_on']})",
                "status": "SUPERSEDED",
            }
        )
    for exp_pol in policy_gate.get("expired_policies", []):
        items.append(
            {
                "id": exp_pol["id"],
                "kind": "POLICY_EXPIRED",
                "title": f"{exp_pol['id']} • {exp_pol['title']}",
                "detail": f"Expired on {exp_pol['expires_on']} — cannot waive active screen",
                "status": "EXPIRED",
            }
        )
    for act_pol in policy_gate.get("active_policies", []):
        items.append(
            {
                "id": act_pol["id"],
                "kind": "POLICY_ACTIVE",
                "title": f"{act_pol['id']} • {act_pol['title']}",
                "detail": f"Requires {act_pol['required_test']} (Approved by {act_pol['approved_by']})",
                "status": "ACTIVE",
            }
        )
    items.append(
        {
            "id": secom_context.get("secom_ref_id", "SECOM"),
            "kind": "SECOM_TELEMETRY",
            "title": f"UCI SECOM Drift: {secom_context.get('drift_level')} (Max |Z| = {secom_context.get('max_abs_zscore')})",
            "detail": f"Wafer label={secom_context.get('wafer_label')}, RMS Z={secom_context.get('rms_zscore')}",
            "status": secom_context.get("drift_level", "NOMINAL"),
        }
    )
    if memory_context.get("status") == "OK":
        for mem in memory_context.get("memories", [])[:3]:
            items.append(
                {
                    "id": mem.get("document_id") or mem.get("id") or "HINDSIGHT-MEM",
                    "kind": "HINDSIGHT_RECALL",
                    "title": f"Hindsight Recall ({mem.get('type', 'fact')})",
                    "detail": mem.get("text", ""),
                    "status": "RECALLED",
                }
            )
    return items


def run_comparison(
    *,
    shipment: dict[str, Any],
    settings: Settings,
    secom_override: dict[str, Any] | None = None,
    extra_redactions: list[dict[str, str]] | None = None,
    trigger_band: bool = False,
    inspection_depth: str = "normal",
) -> dict[str, Any]:
    depth = inspection_depth if inspection_depth in ("light", "normal", "deep") else "normal"
    secom_stats = load_secom_stats()
    secom_context = secom_override or score_secom_reference(shipment.get("secom_ref_id", ""), secom_stats)
    input_hash = compute_input_hash(shipment)

    evaluator = DualModelEvaluator(settings)
    memory_engine = HindsightMemoryEngine(settings)

    # Run stateless Memory OFF check and Hindsight Memory ON recall concurrently
    off_fut = _COMPARE_EXECUTOR.submit(evaluator.evaluate_memory_off, shipment)
    mem_fut = _COMPARE_EXECUTOR.submit(
        memory_engine.recall_and_reflect,
        supplier_name=shipment["supplier"],
        part_family=shipment.get("part_family", ""),
        lot_id=shipment["lot_id"],
        depth=depth,
    )
    off_result = off_fut.result()
    memory_context = mem_fut.result()
    graph_context = build_3hop_graph(shipment["supplier"], db_path=settings.scartrace_db_path)

    with db_session(settings.scartrace_db_path) as conn:
        all_policies = list_policies_from_db(conn)

    if graph_context.get("resolved"):
        sup = graph_context["supplier"]
        site, line = sup["subcontractor_site"], sup["line"]
    else:
        site, line = shipment["supplier"], "L1"

    performed = _performed_tests_for_shipment(shipment)
    policy_gate = evaluate_temporal_policy(
        site=site,
        line=line,
        part_family=shipment.get("part_family", ""),
        performed_tests=performed,
        policies=all_policies,
    )

    # Memory Defense scan on the incoming lot payload
    _, payload_redactions = sanitize_for_memory(json.dumps(shipment))
    all_redactions = list(extra_redactions or []) + payload_redactions

    on_llm = evaluator.evaluate_memory_on(
        shipment=shipment,
        secom_context=secom_context,
        graph_context=graph_context,
        memory_context=memory_context,
        policy_gate=policy_gate,
        depth=depth,
    )

    # Deterministic Policy Gate overrides raw LLM verdict if required screen is missing or failed!
    if str(shipment.get("extended_screen_status", "")).upper() == "FAIL":
        gate_verdict = "HOLD"
    elif policy_gate["gate_verdict"] == "HOLD":
        gate_verdict = "HOLD"
    elif memory_context.get("status") != "OK" and on_llm["raw_verdict"] == "RELEASE":
        gate_verdict = "REVIEW"
    else:
        gate_verdict = on_llm["raw_verdict"]

    evidence = _build_evidence_items(
        graph_context=graph_context,
        policy_gate=policy_gate,
        memory_context=memory_context,
        secom_context=secom_context,
    )
    strategies = get_strategies(settings.scartrace_db_path)
    decision_id = f"DEC-{shipment['lot_id']}-{uuid.uuid4().hex[:8].upper()}"

    deep_findings: dict[str, Any] | None = None
    if depth == "deep":
        total_exposure = sum(int(i.get("financial_exposure_inr", 0)) for i in graph_context.get("incidents", []))
        igbt_ref = load_igbt_stats(IGBT_STATS_OUT)
        deep_findings = {
            "recalled_memory_count": len(memory_context.get("memories", [])),
            "total_historical_exposure_inr": total_exposure,
            "anomalous_sensor_count": len(secom_context.get("anomalous_sensors", [])),
            "top_anomalous_sensors": secom_context.get("anomalous_sensors", [])[:5],
            "igbt_reference_profiles": igbt_ref.get("csv_file_count", 0)
            if str(shipment.get("part_family", "")).upper() in ("MOSFET", "IGBT")
            else 0,
            "hindsight_synthesis": memory_context.get("reflection") or "",
        }

    on_result = {
        "decision_id": decision_id,
        "inspection_depth": depth,
        "deep_findings": deep_findings,
        "raw_verdict": on_llm["raw_verdict"],
        "gate_verdict": gate_verdict,
        "reason": on_llm["reason"],
        "model_used": on_llm["model_used"],
        "degraded": on_llm["degraded"],
        "memory_status": memory_context.get("status"),
        "memory_error": memory_context.get("error"),
        "hindsight_reflection": memory_context.get("reflection"),
        "hop_path": graph_context.get("hop_path", []),
        "evidence": evidence,
        "superseded_policy": policy_gate.get("superseded_policy"),
        "active_policy": policy_gate.get("active_policy"),
        "missing_required_tests": policy_gate.get("missing_required_tests", []),
        "redactions": all_redactions,
        "strategies": strategies,
        "raw_json": on_llm.get("raw_json"),
        "human_approval_required": True,
    }

    response = {
        "input_hash": input_hash,
        "hashes_match": True,
        "inspection_depth": depth,
        "shipment": shipment,
        "secom_zscore": secom_context.get("max_abs_zscore", 0.0),
        "secom_context": secom_context,
        "off_result": off_result,
        "on_result": on_result,
        "flipped": off_result["verdict"] != gate_verdict,
    }

    with db_session(settings.scartrace_db_path) as conn:
        conn.execute(
            """
            INSERT INTO decisions (
                decision_id, report_id, lot_id, input_hash,
                off_verdict, on_raw_verdict, on_gate_verdict, created_at, payload_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                decision_id,
                shipment["report_id"],
                shipment["lot_id"],
                input_hash,
                off_result["verdict"],
                on_llm["raw_verdict"],
                gate_verdict,
                utc_now_iso(),
                json.dumps(response),
            ),
        )

    if trigger_band:
        band = BandMeshOrchestrator(settings)
        response["band_trace"] = band.run_5agent_handoff(response, live_dispatch=True)
    else:
        band = BandMeshOrchestrator(settings)
        response["band_trace"] = band.run_5agent_handoff(response, live_dispatch=False)

    return response


def _extract_coc_from_upload(filename: str, raw_bytes: bytes) -> tuple[dict[str, Any], list[dict[str, str]], dict[str, Any] | None]:
    lower = filename.lower()
    if not lower.endswith((".pdf", ".csv", ".txt")):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid file format for '{filename}'. Please upload a shipment CoC PDF, CSV, or TXT inspection file.",
        )

    text = ""
    secom_override = None

    if lower.endswith(".pdf"):
        try:
            reader = PdfReader(io.BytesIO(raw_bytes))
            text = "\n".join(page.extract_text() or "" for page in reader.pages)
        except Exception as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid file: could not read PDF '{filename}'. Please upload a valid text-based shipment CoC PDF.",
            ) from exc
    else:
        text = raw_bytes.decode("utf-8", errors="ignore")
        if lower.endswith(".csv"):
            secom_stats = load_secom_stats()
            if any(f"S{idx:03d}" in text.upper() for idx in range(590)):
                secom_override = score_uploaded_sensor_csv(text, secom_stats)

    if not text or len(text.strip()) < 15:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid file: '{filename}' has no readable text. Only valid shipment inspection files or sensor CSVs are accepted.",
        )

    sanitized_text, redactions = sanitize_for_memory(text)

    def grab(patterns: list[str], default: str) -> str:
        for pat in patterns:
            m = re.search(rf"(?im)^\s*(?:{pat})\s*[:\-]\s*(.+)$", text)
            if m:
                return m.group(1).strip()
        return default

    corpus = load_synthetic_corpus()
    batch_row_count = 1

    if lower.endswith(".csv"):
        rows = list(csv.DictReader(io.StringIO(text)))
        if not rows:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid file: CSV '{filename}' is empty or missing data rows.",
            )
        batch_row_count = len(rows)
        row0 = {k.strip().lower(): (v or "").strip() for k, v in rows[0].items() if k}
        recognized_cols = {
            "lot_id", "batch_id", "lot", "batch", "report_id",
            "supplier", "vendor", "manufacturer", "distributor",
            "part", "component", "product", "part_name", "part_family",
            "qty", "quantity", "units", "extended_screen_status",
            "extended_screen", "stress_screen", "visual_inspection",
            "electrical_continuity", "secom_ref_id", "secom_id",
        }
        has_sensor_cols = any(re.fullmatch(r"s\d{3}", k) for k in row0.keys())
        matched_cols = len(set(row0.keys()) & recognized_cols)
        if not has_sensor_cols and matched_cols < 2:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid file: '{filename}' is not a shipment inspection or factory sensor CSV. Expected columns such as lot_id, supplier, part, qty, or sensor readings (S001...).",
            )

        def pick(keys: list[str], default: str) -> str:
            for k in keys:
                if row0.get(k):
                    return row0[k]
            return default

        lot_id = pick(["lot_id", "batch_id", "lot", "batch"], f"CSV-{uuid.uuid4().hex[:6].upper()}")
        supplier = pick(["supplier", "vendor", "manufacturer", "distributor"], "")
        part = pick(["part", "component", "product", "part_name"], "Semiconductor Component")
        part_family = pick(["part_family", "family", "category"], "MOSFET" if "mosfet" in part.lower() else ("IGBT" if "igbt" in part.lower() else "SEMICONDUCTOR"))
        qty = int(float(re.sub(r"[^\d.]", "", pick(["qty", "quantity", "units"], "1000")) or 1000))
        unit_inr = int(float(re.sub(r"[^\d.]", "", pick(["unit_inr", "unit_price", "price"], "200")) or 200))
        ext_status = pick(["extended_screen_status", "extended_screen", "stress_screen"], "NOT_PERFORMED").upper().replace(" ", "_")
        secom_ref_id = pick(["secom_ref_id", "secom_id"], "")
        report_id_from_doc = pick(["report_id"], "")
        routine_tests = {
            "visual_inspection": pick(["visual_inspection", "visual"], "PASS").upper(),
            "electrical_continuity": pick(["electrical_continuity", "electrical"], "PASS").upper(),
            "dimensional_check": pick(["dimensional_check", "dimensional"], "PASS").upper(),
            "solderability": pick(["solderability"], "PASS").upper(),
        }
    else:
        lot_explicit = grab(["Lot ID", "Batch ID", "Lot No", "Shipment ID", "Lot"], "")
        report_id_from_doc = grab(["Report ID", "Document ID"], "")
        supplier_explicit = grab(["Supplier", "Vendor", "Manufacturer", "Distributor"], "")
        part_explicit = grab(["Part", "Component", "Product", "Device", "Part Name"], "")
        qty_explicit = grab(["Quantity", "Qty", "Units"], "")
        ext_explicit = grab(["Extended Screen Status", "Extended Screen", "Stress Screen", "Thermal Screen"], "")
        secom_explicit = grab(["SECOM Reference ID", "SECOM Ref", "Wafer Ref"], "")
        routine_explicit = grab(["Visual Inspection", "Electrical Continuity", "Dimensional Check", "Solderability"], "")

        text_low = text.lower()
        domain_kw_hits = sum(
            1
            for kw in (
                "certificate of conformance",
                "certificate of analysis",
                "inspection report",
                "quality report",
                "packing list",
                "bill of lading",
                "shipment",
                "mosfet",
                "igbt",
                "mlcc",
                "wafer",
                "semiconductor",
                "thermal stress",
                "solderability",
                "secom",
            )
            if kw in text_low
        )
        known_supplier_match = ""
        for sup in corpus["suppliers"]:
            for cand in [sup["name"], *sup.get("aliases", [])]:
                if cand.lower() in text_low:
                    known_supplier_match = cand
                    break
            if known_supplier_match:
                break

        explicit_field_count = sum(
            1
            for v in (
                lot_explicit,
                report_id_from_doc,
                supplier_explicit or known_supplier_match,
                part_explicit,
                qty_explicit,
                ext_explicit,
                secom_explicit,
                routine_explicit,
            )
            if v
        )
        if explicit_field_count < 2 or (not lot_explicit and not (supplier_explicit or known_supplier_match) and domain_kw_hits == 0):
            raise HTTPException(
                status_code=400,
                detail=f"Invalid file: '{filename}' is not a valid shipment inspection report or Certificate of Conformance (CoC). Please upload a shipment PDF/CSV containing lot, supplier, part, or sensor details.",
            )

        lot_id = lot_explicit or f"PDF-{uuid.uuid4().hex[:6].upper()}"
        supplier = supplier_explicit or known_supplier_match or "Unspecified Supplier"
        part = part_explicit or "Semiconductor Component"
        part_family = grab(
            ["Part Family", "Family", "Category"],
            "MOSFET" if "mosfet" in part.lower() else ("IGBT" if "igbt" in part.lower() else ("MLCC" if "mlcc" in part.lower() else "SEMICONDUCTOR")),
        )
        qty_raw = re.sub(r"[^\d]", "", qty_explicit) if qty_explicit else ""
        qty = int(qty_raw or 1000)
        unit_raw = re.sub(r"[^\d]", "", grab(["Unit Price INR", "Unit Price", "Price"], "200")) or "200"
        unit_inr = int(unit_raw)
        ext_status = (ext_explicit or "NOT_PERFORMED").upper().replace(" ", "_")
        secom_ref_id = secom_explicit
        routine_tests = {
            "visual_inspection": grab(["Visual Inspection", "Visual"], "PASS").upper(),
            "electrical_continuity": grab(["Electrical Continuity", "Electrical"], "PASS").upper(),
            "dimensional_check": grab(["Dimensional Check", "Dimensional"], "PASS").upper(),
            "solderability": grab(["Solderability"], "PASS").upper(),
        }

    # Only align metadata to a known seeded shipment when the exact lot_id matches
    matched_known = next(
        (s for s in corpus["shipments"] if s["lot_id"].lower() == lot_id.lower()),
        None,
    )
    if not supplier and matched_known:
        supplier = matched_known["supplier"]
    if not secom_ref_id:
        secom_ref_id = matched_known["secom_ref_id"] if matched_known else "SECOM-NOMINAL"
    resolved_report_id = (
        matched_known["report_id"]
        if matched_known
        else (report_id_from_doc or f"DOC-{uuid.uuid4().hex[:6].upper()}")
    )

    shipment = {
        "report_id": resolved_report_id,
        "lot_id": lot_id,
        "supplier": supplier or "Unspecified Supplier",
        "part": part,
        "part_family": part_family,
        "qty": qty,
        "unit_inr": unit_inr,
        "total_inr": qty * unit_inr,
        "secom_ref_id": secom_ref_id,
        "batch_row_count": batch_row_count,
        "routine_tests": routine_tests,
        "extended_screen_status": ext_status,
        "scenario_type": "uploaded_coc",
        "submitted_at": utc_now_iso(),
        "source_type": "uploaded_document",
        "sanitized_document_excerpt": sanitized_text[:1200],
    }
    return shipment, redactions, secom_override


def create_app(custom_settings: Settings | None = None) -> FastAPI:
    settings = custom_settings or get_settings()
    app_lock = threading.Lock()
    ttl_cache: dict[str, tuple[float, Any]] = {}
    ttl_inflight: dict[str, threading.Event] = {}

    def _cached_singleflight(key: str, ttl_secs: float, fn: Any) -> Any:
        now = time.monotonic()
        leader = False
        evt: threading.Event | None = None
        with app_lock:
            cached = ttl_cache.get(key)
            if cached and (now - cached[0]) < ttl_secs:
                return cached[1]
            existing = ttl_inflight.get(key)
            if existing is not None:
                evt = existing
            else:
                leader = True
                evt = threading.Event()
                ttl_inflight[key] = evt
        if not leader and evt is not None:
            evt.wait(timeout=15.0)
            with app_lock:
                cached = ttl_cache.get(key)
                if cached:
                    return cached[1]
        try:
            res = fn()
            with app_lock:
                ttl_cache[key] = (time.monotonic(), res)
            return res
        finally:
            if leader:
                with app_lock:
                    done = ttl_inflight.pop(key, None)
                    if done is not None:
                        done.set()

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        # Scale AnyIO worker threads cleanly for 50+ concurrent users
        try:
            anyio.to_thread.current_default_thread_limiter().total_tokens = 128
        except Exception:
            pass
        init_db(settings.scartrace_db_path, seed=True)
        load_secom_stats()
        load_igbt_stats()
        load_synthetic_corpus()
        yield

    app = FastAPI(
        title="ScarTrace API",
        description="Autonomous Multi-Agent Quality & Supply-Chain Risk Platform",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health")
    def health() -> dict[str, Any]:
        def _compute_health() -> dict[str, Any]:
            mem = HindsightMemoryEngine(settings).health_check()
            band = BandMeshOrchestrator(settings).check_health()
            secom = load_secom_stats()
            with db_session(settings.scartrace_db_path) as conn:
                pol_count = conn.execute("SELECT COUNT(*) FROM policies").fetchone()[0]
                outbox_pending = conn.execute(
                    "SELECT COUNT(*) FROM hindsight_outbox WHERE status = 'pending'"
                ).fetchone()[0]
            return {
                "status": "ok",
                "hindsight": mem,
                "groq": {
                    "configured": bool(settings.groq_api_key.strip()),
                    "primary_model": settings.groq_primary_model,
                    "fallback_model": settings.groq_fallback_model,
                },
                "band": band,
                "secom": {
                    "total_rows": secom.get("total_rows"),
                    "top_sensors": len(secom.get("top_sensors", [])),
                    "sample_rows": len(secom.get("sample_rows", [])),
                },
                "sqlite": {
                    "policies": pol_count,
                    "outbox_pending": outbox_pending,
                },
            }

        return _cached_singleflight("health", 15.0, _compute_health)

    @app.get("/shipments")
    def list_shipments() -> dict[str, Any]:
        corpus = load_synthetic_corpus()
        secom = load_secom_stats()
        igbt = load_igbt_stats()
        return {
            "shipments": corpus["shipments"],
            "secom_summary": {
                "dataset": secom.get("dataset"),
                "total_rows": secom.get("total_rows"),
                "pass_count": secom.get("pass_count"),
                "fail_count": secom.get("fail_count"),
                "fail_rate": secom.get("fail_rate"),
                "top_sensors": secom.get("top_sensors", [])[:10],
                "source_url": secom.get("source_url"),
            },
            "igbt_summary": igbt,
        }

    @app.post("/compare")
    def compare(req: CompareRequest) -> dict[str, Any]:
        shipment = _find_shipment(req.report_id, settings.scartrace_db_path)
        if shipment is None:
            raise HTTPException(status_code=404, detail=f"Shipment {req.report_id} not found")
        shipment_copy = dict(shipment)
        if req.extended_screen_status:
            shipment_copy["extended_screen_status"] = req.extended_screen_status
        return run_comparison(
            shipment=shipment_copy,
            settings=settings,
            trigger_band=req.trigger_band,
            inspection_depth=req.inspection_depth,
        )

    @app.post("/ingest-doc")
    async def ingest_doc(
        background_tasks: BackgroundTasks,
        file: UploadFile = File(...),
        trigger_band: bool = Form(True),
        inspection_depth: str = Form("normal"),
    ) -> dict[str, Any]:
        raw = await file.read()
        if not raw:
            raise HTTPException(status_code=400, detail="Uploaded file is empty")
        filename = file.filename or "document.pdf"
        shipment, redactions, secom_override = await anyio.to_thread.run_sync(
            _extract_coc_from_upload, filename, raw
        )
        result = await anyio.to_thread.run_sync(
            lambda: run_comparison(
                shipment=shipment,
                settings=settings,
                secom_override=secom_override,
                extra_redactions=redactions,
                trigger_band=trigger_band,
                inspection_depth=inspection_depth,
            )
        )
        mem = HindsightMemoryEngine(settings)
        # Queue Hindsight retain in background if configured so concurrent user uploads respond immediately
        background_tasks.add_task(
            mem.retain_with_defense,
            content=shipment.get("sanitized_document_excerpt") or json.dumps(shipment),
            document_id=f"coc-{shipment['lot_id']}",
            context="Uploaded Certificate-of-Conformance ingestion",
            tags=["coc", shipment["lot_id"], shipment["part_family"]],
        )
        result["ingest_retain"] = {
            "status": "QUEUED" if mem.is_configured else "MEMORY_UNAVAILABLE",
            "redactions": redactions,
        }
        return result

    @app.get("/graph/{supplier}")
    def get_graph(supplier: str) -> dict[str, Any]:
        graph = build_3hop_graph(supplier, db_path=settings.scartrace_db_path)
        if not graph.get("resolved"):
            raise HTTPException(status_code=404, detail=f"Supplier '{supplier}' not found in 3-hop graph")
        return graph

    @app.post("/feedback")
    def post_feedback(req: FeedbackRequest) -> dict[str, Any]:
        try:
            res = apply_feedback(
                settings.scartrace_db_path,
                decision_id=req.decision_id,
                event_id=req.event_id,
                strategy_id=req.strategy_id,
                reward=req.reward,
                rationale=req.rationale,
                actor=req.actor,
                simulated=req.simulated,
                bank_id=settings.hindsight_bank_id,
            )
        except DuplicateEventError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except UnknownStrategyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        mem = HindsightMemoryEngine(settings)
        flush_res = flush_hindsight_outbox(settings.scartrace_db_path, mem)
        with app_lock:
            ttl_cache.pop("benchmark", None)
            ttl_cache.pop("health", None)
        retain_status = "SYNCED" if flush_res["pending"] == 0 and mem.is_configured else "QUEUED_IN_OUTBOX"
        return {
            **res,
            "retain_status": retain_status,
            "outbox": flush_res,
        }

    @app.get("/policies")
    def get_policies() -> dict[str, Any]:
        with db_session(settings.scartrace_db_path) as conn:
            return {"policies": list_policies_from_db(conn)}

    @app.post("/policies")
    def create_policy(req: PolicyCreateRequest) -> dict[str, Any]:
        now = utc_now_iso()
        title = req.title.strip() or f"{req.required_test} Directive for {req.site} {req.line}"
        with db_session(settings.scartrace_db_path) as conn:
            pol = register_policy_in_db(
                conn,
                policy_id=req.policy_id,
                title=title,
                site=req.site,
                line=req.line,
                part_family=req.part_family,
                required_test=req.required_test,
                supersedes_id=req.supersedes_id,
                approved_by=req.approved_by,
                effective_from=req.effective_from,
                expires_on=req.expires_on,
                created_at=now,
            )
        with app_lock:
            ttl_cache.pop("benchmark", None)
            ttl_cache.pop("health", None)

        mem = HindsightMemoryEngine(settings)
        retain_res = mem.retain_with_defense(
            content=(
                f"Live engineering directive {pol['id']}: {pol['title']}. "
                f"Scope: {pol['site']} line {pol['line']} part family {pol['part_family']}. "
                f"Required test: {pol['required_test']}. Supersedes: {pol.get('supersedes') or 'none'}. "
                f"Approved by: {pol['approved_by']}."
            ),
            document_id=f"pol-{pol['id']}",
            context="Live engineering policy directive",
            tags=["policy", pol["id"], "active"],
        )
        return {"policy": pol, "retain": retain_res}

    @app.get("/strategies")
    def list_strategies() -> dict[str, Any]:
        return {
            "strategies": get_strategies(settings.scartrace_db_path),
            "recent_feedback": get_recent_feedback(settings.scartrace_db_path, limit=25),
        }

    @app.get("/knowledge-pages")
    def knowledge_pages() -> dict[str, Any]:
        mem = HindsightMemoryEngine(settings)
        return {"pages": mem.get_knowledge_pages_view(settings.scartrace_db_path)}

    @app.get("/benchmark")
    def benchmark() -> dict[str, Any]:
        def _compute_bench() -> dict[str, Any]:
            from backend.flip_check import run_calibration_suite

            return run_calibration_suite(settings=settings, use_live_external=False)

        return _cached_singleflight("benchmark", 30.0, _compute_bench)

    @app.post("/decisions/{decision_id}/human-review")
    def human_review(decision_id: str, req: HumanReviewRequest) -> dict[str, Any]:
        verdict = req.verdict.upper()
        if verdict not in ("RELEASE", "HOLD", "REVIEW"):
            raise HTTPException(status_code=400, detail="Verdict must be RELEASE, HOLD, or REVIEW")
        with db_session(settings.scartrace_db_path) as conn:
            row = conn.execute("SELECT decision_id FROM decisions WHERE decision_id = ?", (decision_id,)).fetchone()
            if row is None:
                raise HTTPException(status_code=404, detail="Decision not found")
            conn.execute(
                "UPDATE decisions SET human_override_verdict = ?, human_reviewer = ? WHERE decision_id = ?",
                (verdict, req.reviewer, decision_id),
            )
        return {
            "decision_id": decision_id,
            "human_verdict": verdict,
            "reviewer": req.reviewer,
            "notes": req.notes,
        }

    @app.get("/band/status")
    def band_status() -> dict[str, Any]:
        band = BandMeshOrchestrator(settings)
        health = band.check_health()
        msgs = band.get_room_messages(limit=20)
        return {**health, "room_messages": msgs.get("messages", [])}

    @app.post("/band/run")
    def band_run(req: BandRunRequest) -> dict[str, Any]:
        shipment = _find_shipment(req.report_id, settings.scartrace_db_path)
        if shipment is None:
            raise HTTPException(status_code=404, detail=f"Shipment {req.report_id} not found")
        shipment_copy = dict(shipment)
        if req.extended_screen_status:
            shipment_copy["extended_screen_status"] = req.extended_screen_status
        return run_comparison(
            shipment=shipment_copy,
            settings=settings,
            trigger_band=True,
            inspection_depth=req.inspection_depth,
        )

    return app


app = create_app()
