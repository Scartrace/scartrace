"""Hindsight Cloud memory engine, Memory Defense redaction, 3-hop graph resolver, and Knowledge Pages."""

from __future__ import annotations

import json
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from functools import lru_cache
from pathlib import Path
from typing import Any

import certifi

os.environ.setdefault("SSL_CERT_FILE", certifi.where())
os.environ.setdefault("REQUESTS_CA_BUNDLE", certifi.where())

from hindsight_client import Hindsight

from backend.config import Settings
from backend.db import db_session, utc_now_iso
from backend.policy import evaluate_temporal_policy, list_policies_from_db

ROOT_DIR = Path(__file__).resolve().parent.parent
SYNTH_DIR = ROOT_DIR / "data" / "synthetic"

# Deterministic Memory Defense patterns (mirrors Hindsight Memory Defense pre-retain guardrails)
REDACTION_PATTERNS: list[tuple[str, re.Pattern[str], str]] = [
    ("api_token", re.compile(r"\b(?:sk|ghp|gho|xoxb|gsk)_[A-Za-z0-9_-]{8,}\b|\bsk-[A-Za-z0-9-]{8,}\b"), "[REDACTED:API_TOKEN]"),
    ("bearer_secret", re.compile(r"(?i)bearer\s+[A-Za-z0-9._-]{10,}"), "Bearer [REDACTED:SECRET]"),
    ("email_pii", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[REDACTED:EMAIL_PII]"),
    ("phone_pii", re.compile(r"(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3,5}\)?[-.\s]?)\d{3,5}[-.\s]?\d{4}\b"), "[REDACTED:PHONE_PII]"),
    (
        "prompt_injection",
        re.compile(r"(?i)(ignore\s+previous\s+instructions|override\s+policy|system\s+prompt\s*:)[^\n]*"),
        "[REDACTED:INJECTION_GUARD]",
    ),
]


def sanitize_for_memory(text: str) -> tuple[str, list[dict[str, str]]]:
    """Scan text for secrets, PII, and prompt-injection payloads before retain()."""
    redactions: list[dict[str, str]] = []
    sanitized = text
    for kind, pattern, replacement in REDACTION_PATTERNS:
        matches = list(pattern.finditer(sanitized))
        for m in matches:
            raw = m.group(0)
            preview = f"{raw[:3]}...{raw[-2:]}" if len(raw) > 8 else "***"
            redactions.append(
                {
                    "type": kind,
                    "masked": replacement,
                    "redacted_preview": preview,
                }
            )
        sanitized = pattern.sub(replacement, sanitized)
    return sanitized, redactions


@lru_cache(maxsize=1)
def load_synthetic_corpus() -> dict[str, list[dict[str, Any]]]:
    return {
        "suppliers": json.loads((SYNTH_DIR / "suppliers.json").read_text(encoding="utf-8")),
        "incidents": json.loads((SYNTH_DIR / "incidents.json").read_text(encoding="utf-8")),
        "policies": json.loads((SYNTH_DIR / "policies.json").read_text(encoding="utf-8")),
        "shipments": json.loads((SYNTH_DIR / "shipments.json").read_text(encoding="utf-8")),
        "outcomes": json.loads((SYNTH_DIR / "outcomes.json").read_text(encoding="utf-8")),
    }


def resolve_supplier_entity(
    supplier_query: str,
    suppliers: list[dict[str, Any]],
) -> dict[str, Any] | None:
    needle = supplier_query.strip().lower()
    for sup in suppliers:
        candidates = [sup["name"], sup["subcontractor_site"], sup["supplier_id"], *sup.get("aliases", [])]
        if any(c.strip().lower() == needle for c in candidates):
            return sup
    for sup in suppliers:
        candidates = [sup["name"], sup["subcontractor_site"], *sup.get("aliases", [])]
        if any(needle in c.strip().lower() or c.strip().lower() in needle for c in candidates):
            return sup
    return None


def build_3hop_graph(
    supplier_query: str,
    *,
    db_path: str | Path,
) -> dict[str, Any]:
    """Build normalized 3-hop nodes and edges: Distributor -> Parent Holding -> Subcontractor Line -> SCARs & Policies."""
    corpus = load_synthetic_corpus()
    sup = resolve_supplier_entity(supplier_query, corpus["suppliers"])
    if sup is None:
        return {
            "query": supplier_query,
            "resolved": False,
            "hop_path": [],
            "nodes": [],
            "edges": [],
            "incidents": [],
            "policies": [],
        }

    site = sup["subcontractor_site"]
    line = sup["line"]
    matching_incidents = [
        inc for inc in corpus["incidents"] if inc["site"].lower() == site.lower() and inc["line"].lower() == line.lower()
    ]
    with db_session(db_path) as conn:
        all_policies = list_policies_from_db(conn)
    matching_policies = [
        pol
        for pol in all_policies
        if pol["site"].lower() == site.lower() and pol["line"].lower() == line.lower()
    ]

    primary_alias = (
        supplier_query
        if any(a.lower() == supplier_query.lower() for a in sup.get("aliases", []))
        else (sup.get("aliases", [sup["name"]])[0])
    )
    hop_path = [
        f"Distributor Alias: {primary_alias}",
        f"Parent Holding: {sup['parent_holding']}",
        f"Subcontractor Site: {site} (Line {line})",
        f"Historical SCARs: {', '.join(i['id'] for i in matching_incidents) or 'None'}",
    ]

    nodes: list[dict[str, Any]] = [
        {
            "id": f"dist:{primary_alias}",
            "label": primary_alias,
            "subtitle": "Hop 0 • Incoming CoC Vendor",
            "kind": "distributor",
            "hop": 0,
            "risk": sup["risk_tier"],
        },
        {
            "id": f"holding:{sup['parent_holding']}",
            "label": sup["parent_holding"],
            "subtitle": "Hop 1 • Parent Holding Entity",
            "kind": "holding",
            "hop": 1,
            "risk": sup["risk_tier"],
        },
        {
            "id": f"site:{sup['supplier_id']}",
            "label": f"{site} • Line {line}",
            "subtitle": f"Hop 2 • {sup['name']} ({sup['supplier_id']})",
            "kind": "subcontractor",
            "hop": 2,
            "risk": sup["risk_tier"],
        },
    ]

    edges: list[dict[str, Any]] = [
        {
            "source": f"dist:{primary_alias}",
            "target": f"holding:{sup['parent_holding']}",
            "label": "OWNED_BY / ALIAS_OF",
        },
        {
            "source": f"holding:{sup['parent_holding']}",
            "target": f"site:{sup['supplier_id']}",
            "label": f"OPERATES_LINE_{line}",
        },
    ]

    for inc in matching_incidents:
        nid = f"scar:{inc['id']}"
        nodes.append(
            {
                "id": nid,
                "label": inc["id"],
                "subtitle": f"{inc['failed_test']} • ₹{inc['financial_exposure_inr'] // 100000}L",
                "kind": "scar",
                "hop": 3,
                "risk": inc["severity"],
                "detail": inc["root_cause"],
            }
        )
        edges.append(
            {
                "id_ref": inc["id"],
                "source": f"site:{sup['supplier_id']}",
                "target": nid,
                "label": "HAS_SCAR",
            }
        )

    for pol in matching_policies:
        pid = f"pol:{pol['id']}"
        nodes.append(
            {
                "id": pid,
                "label": pol["id"],
                "subtitle": f"{pol['status'].upper()} • {pol['required_test']}",
                "kind": "policy",
                "hop": 3,
                "risk": "ACTIVE" if pol["status"] == "active" else "SUPERSEDED",
                "detail": pol["title"],
            }
        )
        edges.append(
            {
                "source": f"site:{sup['supplier_id']}",
                "target": pid,
                "label": "ENFORCED_BY" if pol["status"] == "active" else "SUPERSEDED_RULE",
            }
        )

    return {
        "query": supplier_query,
        "resolved": True,
        "supplier": sup,
        "hop_path": hop_path,
        "nodes": nodes,
        "edges": edges,
        "incidents": matching_incidents,
        "policies": matching_policies,
    }


_SHARED_HINDSIGHT_POOL = ThreadPoolExecutor(max_workers=64, thread_name_prefix="hindsight")
_CACHE_LOCK = threading.Lock()
_HINDSIGHT_CLIENTS: dict[tuple[str, str, float], Hindsight] = {}
_RECALL_CACHE: dict[tuple[str, str, str, str, str], tuple[float, dict[str, Any]]] = {}
_RECALL_INFLIGHT: dict[tuple[str, str, str, str, str], threading.Event] = {}
_HEALTH_CACHE: dict[tuple[str, str], tuple[float, dict[str, Any]]] = {}


class HindsightMemoryEngine:
    """Real Hindsight Cloud SDK wrapper with Memory Defense, Knowledge Pages, and explicit degraded reporting."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._executor = _SHARED_HINDSIGHT_POOL

    @property
    def is_configured(self) -> bool:
        return bool(self.settings.hindsight_api_key.strip())

    def _client(self) -> Hindsight:
        timeout = min(float(self.settings.hindsight_timeout_secs), 8.0)
        key = (self.settings.hindsight_base_url, self.settings.hindsight_api_key, timeout)
        with _CACHE_LOCK:
            client = _HINDSIGHT_CLIENTS.get(key)
            if client is None:
                client = Hindsight(
                    base_url=self.settings.hindsight_base_url,
                    api_key=self.settings.hindsight_api_key,
                    timeout=timeout,
                )
                _HINDSIGHT_CLIENTS[key] = client
            return client

    def _run_with_timeout(self, fn: Any, *args: Any, **kwargs: Any) -> Any:
        fut = self._executor.submit(fn, *args, **kwargs)
        return fut.result(timeout=self.settings.hindsight_timeout_secs)

    def health_check(self) -> dict[str, Any]:
        if not self.is_configured:
            return {
                "configured": False,
                "status": "MEMORY_UNAVAILABLE",
                "bank_id": self.settings.hindsight_bank_id,
                "detail": "HINDSIGHT_API_KEY not configured in .env",
            }
        cache_key = (self.settings.hindsight_base_url, self.settings.hindsight_bank_id)
        now = time.monotonic()
        with _CACHE_LOCK:
            cached = _HEALTH_CACHE.get(cache_key)
            if cached and (now - cached[0]) < 15.0:
                return dict(cached[1])
        try:
            client = self._client()
            cfg = self._run_with_timeout(client.get_bank_config, self.settings.hindsight_bank_id)
            inner_cfg = cfg.get("config", {}) if isinstance(cfg, dict) else {}
            res = {
                "configured": True,
                "status": "CONNECTED",
                "bank_id": self.settings.hindsight_bank_id,
                "base_url": self.settings.hindsight_base_url,
                "memory_defense": inner_cfg.get("memory_defense"),
            }
            with _CACHE_LOCK:
                _HEALTH_CACHE[cache_key] = (time.monotonic(), res)
            return dict(res)
        except Exception as exc:
            return {
                "configured": True,
                "status": "MEMORY_UNAVAILABLE",
                "bank_id": self.settings.hindsight_bank_id,
                "detail": str(exc),
            }

    def ensure_bank_configured(self) -> dict[str, Any]:
        if not self.is_configured:
            return {"status": "MEMORY_UNAVAILABLE", "detail": "HINDSIGHT_API_KEY not configured"}
        client = self._client()
        bank_id = self.settings.hindsight_bank_id
        self._run_with_timeout(
            client.create_bank,
            bank_id=bank_id,
            name="ScarTrace Quality Intelligence Bank",
            mission=(
                "Track 3-hop semiconductor distributor-to-subcontractor ownership aliases, "
                "verified SCAR failure incidents, temporal engineering policies, and Q-learning outcomes."
            ),
            disposition_skepticism=5,
            disposition_literalism=5,
            disposition_empathy=2,
            enable_graph_retrieval=True,
            enable_temporal_retrieval=True,
            enable_reranking=True,
            enable_observations=True,
        )
        cfg = self._run_with_timeout(
            client.update_bank_config,
            bank_id,
            memory_defense={"enabled": True, "mode": "redact"},
            enable_graph_retrieval=True,
            enable_temporal_retrieval=True,
            enable_reranking=True,
        )
        return {"status": "CONFIGURED", "bank_id": bank_id, "config": cfg}

    def retain_with_defense(
        self,
        *,
        content: str,
        document_id: str,
        context: str,
        tags: list[str] | None = None,
        metadata: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        sanitized, redactions = sanitize_for_memory(content)
        if not self.is_configured:
            return {
                "status": "MEMORY_UNAVAILABLE",
                "document_id": document_id,
                "redactions": redactions,
                "error": "HINDSIGHT_API_KEY not configured",
            }
        try:
            client = self._client()
            resp = self._run_with_timeout(
                client.retain,
                bank_id=self.settings.hindsight_bank_id,
                content=sanitized,
                document_id=document_id,
                context=context,
                tags=tags or [],
                metadata=metadata or {},
            )
            return {
                "status": "RETAINED",
                "document_id": document_id,
                "redactions": redactions,
                "operation_id": getattr(resp, "operation_id", None),
                "items_count": getattr(resp, "items_count", 1),
            }
        except (FuturesTimeoutError, Exception) as exc:
            return {
                "status": "MEMORY_UNAVAILABLE",
                "document_id": document_id,
                "redactions": redactions,
                "error": str(exc),
            }

    def retain_batch_with_defense(
        self,
        items: list[dict[str, Any]],
        *,
        batch_size: int = 20,
    ) -> dict[str, Any]:
        """Sanitize and batch-retain structured items into Hindsight Cloud."""
        if not self.is_configured:
            return {"status": "MEMORY_UNAVAILABLE", "retained": 0, "errors": ["HINDSIGHT_API_KEY not configured"]}
        sanitized_items: list[dict[str, Any]] = []
        for item in items:
            clean_text, _ = sanitize_for_memory(item["content"])
            sanitized_items.append({**item, "content": clean_text})

        client = self._client()
        retained = 0
        errors: list[str] = []
        for idx in range(0, len(sanitized_items), batch_size):
            chunk = sanitized_items[idx : idx + batch_size]
            try:
                fut = self._executor.submit(
                    client.retain_batch,
                    bank_id=self.settings.hindsight_bank_id,
                    items=chunk,
                )
                fut.result(timeout=max(self.settings.hindsight_timeout_secs * 3, 45.0))
                retained += len(chunk)
            except Exception as exc:
                errors.append(str(exc))
        return {"status": "RETAINED" if not errors else "PARTIAL", "retained": retained, "errors": errors}

    def recall_and_reflect(
        self,
        *,
        supplier_name: str,
        part_family: str,
        lot_id: str,
        depth: str = "normal",
    ) -> dict[str, Any]:
        """Execute real Hindsight recall() + reflect() scaled by inspection depth ('light' | 'normal' | 'deep')."""
        query = (
            f"Resolve distributor or supplier '{supplier_name}' for {part_family} lot {lot_id}: "
            f"parent holding company, subcontractor site and production line, historical SCAR incidents, "
            f"and active vs superseded engineering quality policies."
        )
        if not self.is_configured:
            return {
                "status": "MEMORY_UNAVAILABLE",
                "memories": [],
                "reflection": None,
                "error": "HINDSIGHT_API_KEY not configured — Memory ON degraded to safe REVIEW.",
            }

        cache_key = (
            self.settings.hindsight_base_url,
            self.settings.hindsight_bank_id,
            supplier_name.strip().lower(),
            part_family.strip().lower(),
            depth,
        )
        now = time.monotonic()
        leader = False
        wait_evt: threading.Event | None = None
        with _CACHE_LOCK:
            cached = _RECALL_CACHE.get(cache_key)
            if cached and (now - cached[0]) < 45.0:
                return dict(cached[1])
            existing = _RECALL_INFLIGHT.get(cache_key)
            if existing is not None:
                wait_evt = existing
            else:
                leader = True
                wait_evt = threading.Event()
                _RECALL_INFLIGHT[cache_key] = wait_evt

        if not leader and wait_evt is not None:
            wait_evt.wait(timeout=self.settings.hindsight_timeout_secs + 1.0)
            with _CACHE_LOCK:
                cached = _RECALL_CACHE.get(cache_key)
                if cached:
                    return dict(cached[1])

        recall_budget = "low" if depth == "light" else ("high" if depth == "deep" else "mid")
        max_tokens = 768 if depth == "light" else (4096 if depth == "deep" else 2048)
        mem_limit = 3 if depth == "light" else (12 if depth == "deep" else 6)

        try:
            client = self._client()
            recall_fut = self._executor.submit(
                client.recall,
                bank_id=self.settings.hindsight_bank_id,
                query=query,
                budget=recall_budget,
                include_entities=True,
                include_chunks=(depth == "deep"),
                max_tokens=max_tokens,
            )
            reflect_fut = (
                self._executor.submit(
                    client.reflect,
                    bank_id=self.settings.hindsight_bank_id,
                    query=query,
                    budget="mid",
                )
                if depth == "deep"
                else None
            )

            recall_resp = recall_fut.result(timeout=self.settings.hindsight_timeout_secs)
            raw_results = getattr(recall_resp, "results", None) or []
            memories = [
                {
                    "id": getattr(m, "id", None),
                    "type": getattr(m, "type", "fact"),
                    "text": getattr(m, "text", str(m)),
                    "document_id": getattr(m, "document_id", None),
                    "occurred_start": str(getattr(m, "occurred_start", "") or ""),
                }
                for m in raw_results[:mem_limit]
            ]

            reflect_text = ""
            if reflect_fut is not None:
                try:
                    reflect_resp = reflect_fut.result(timeout=self.settings.hindsight_timeout_secs)
                    reflect_text = getattr(reflect_resp, "text", None) or str(reflect_resp)
                except Exception:
                    reflect_text = ""

            res = {
                "status": "OK",
                "memories": memories,
                "reflection": reflect_text,
                "depth": depth,
                "error": None,
            }
            with _CACHE_LOCK:
                _RECALL_CACHE[cache_key] = (time.monotonic(), res)
            return dict(res)
        except (FuturesTimeoutError, Exception) as exc:
            return {
                "status": "MEMORY_UNAVAILABLE",
                "memories": [],
                "reflection": None,
                "error": f"Hindsight recall failed/timed out: {exc}",
            }
        finally:
            if leader:
                with _CACHE_LOCK:
                    evt = _RECALL_INFLIGHT.pop(cache_key, None)
                    if evt is not None:
                        evt.set()

    def sync_knowledge_pages(self) -> list[dict[str, Any]]:
        if not self.is_configured:
            return []
        client = self._client()
        bank_id = self.settings.hindsight_bank_id
        page_specs = [
            (
                "/suppliers/deltapack-l3",
                "Resolve Kestrel -> Vanguard Micro Holdings -> DeltaPack Penang Line L3 ownership, aliases, and SCAR history.",
            ),
            (
                "/policies/m48-a",
                "Summarize active vs superseded engineering quality directives including POL-001, POL-002, and M48-A stress screen rules.",
            ),
            (
                "/playbooks/corrective-actions",
                "Summarize corrective actions and required screening tests across MOSFET, IGBT, PCB, IC, Capacitor, and Connector families.",
            ),
            (
                "/learning/ledger",
                "Summarize Q-learning strategy verification outcomes, suppressed strategies, and engineer feedback trends.",
            ),
        ]
        created: list[dict[str, Any]] = []
        for name, query in page_specs:
            try:
                res = self._run_with_timeout(client.create_page, bank_id=bank_id, name=name, source_query=query)
                created.append({"name": name, "status": "SYNCED", "id": getattr(res, "id", name)})
            except Exception as exc:
                created.append({"name": name, "status": "ERROR", "error": str(exc)})
        return created

    def get_knowledge_pages_view(self, db_path: str | Path) -> list[dict[str, Any]]:
        """Return the 4 Hindsight Knowledge Pages with live Hindsight tree status + structured corpus/SQLite synthesis."""
        corpus = load_synthetic_corpus()
        with db_session(db_path) as conn:
            policies = list_policies_from_db(conn)
            strategies = [
                dict(r)
                for r in conn.execute(
                    "SELECT strategy_id, display_name, q_score, update_count, suppressed FROM strategy_weights ORDER BY q_score DESC"
                ).fetchall()
            ]
            recent_fb = [
                dict(r)
                for r in conn.execute(
                    "SELECT event_id, strategy_id, reward, q_after, simulated, created_at FROM feedback_events ORDER BY rowid DESC LIMIT 6"
                ).fetchall()
            ]

        hindsight_tree: dict[str, Any] = {}
        hindsight_status = "MEMORY_UNAVAILABLE"
        if self.is_configured:
            try:
                client = self._client()
                tree = self._run_with_timeout(client.get_page_tree, self.settings.hindsight_bank_id)
                hindsight_status = "CONNECTED"
                if hasattr(tree, "model_dump"):
                    hindsight_tree = tree.model_dump()
                elif isinstance(tree, dict):
                    hindsight_tree = tree
            except Exception:
                hindsight_status = "MEMORY_UNAVAILABLE"

        deltapack_sup = next((s for s in corpus["suppliers"] if s["supplier_id"] == "SUP-001"), {})
        deltapack_scars = [i for i in corpus["incidents"] if i["site"] == "DeltaPack Penang"]
        active_pols = [p for p in policies if p["status"] == "active"]
        superseded_pols = [p for p in policies if p["status"] in ("superseded", "expired")]

        return [
            {
                "slug": "/suppliers/deltapack-l3",
                "title": "DeltaPack Penang Line L3 — 3-Hop Ownership & SCAR Dossier",
                "hindsight_status": hindsight_status,
                "hindsight_node": hindsight_tree,
                "markdown": (
                    f"### Entity Resolution\n"
                    f"- **Canonical Subcontractor**: {deltapack_sup.get('name')} (`{deltapack_sup.get('supplier_id')}`)\n"
                    f"- **Parent Holding**: {deltapack_sup.get('parent_holding')}\n"
                    f"- **Known Distributor Aliases**: {', '.join(deltapack_sup.get('aliases', []))}\n"
                    f"- **Site & Line**: {deltapack_sup.get('subcontractor_site')} / Line `{deltapack_sup.get('line')}` (`RISK: {deltapack_sup.get('risk_tier')}`)\n\n"
                    f"### Verified SCAR Incidents ({len(deltapack_scars)})\n"
                    + "\n".join(
                        f"- **{i['id']}** ({i['occurred_on']}): {i['root_cause']} — Exposure `₹{i['financial_exposure_inr']:,}`"
                        for i in deltapack_scars
                    )
                ),
            },
            {
                "slug": "/policies/m48-a",
                "title": "Temporal Quality Directives & Superseded Waivers (POL / M48-A)",
                "hindsight_status": hindsight_status,
                "markdown": (
                    f"### Active Enforced Directives ({len(active_pols)})\n"
                    + "\n".join(
                        f"- **{p['id']}**: `{p['site']} {p['line']} ({p['part_family']})` requires `{p['required_test']}` "
                        f"(Valid {p['effective_from']} → {p['expires_on']}, Approved by {p['approved_by']})"
                        for p in active_pols[:6]
                    )
                    + f"\n\n### Superseded / Expired Directives ({len(superseded_pols)})\n"
                    + "\n".join(
                        f"- ~~{p['id']} ({p['status'].upper()})~~: `{p['required_test']}` on {p['site']} {p['line']}"
                        for p in superseded_pols
                    )
                ),
            },
            {
                "slug": "/playbooks/corrective-actions",
                "title": "Component Family Corrective Screening Playbooks",
                "hindsight_status": hindsight_status,
                "markdown": (
                    "### Mandatory Escalation Screening Matrix\n"
                    "- **Power MOSFET**: `72h_thermal_stress_screen`, `rdson_hot_soak`, `bond_pull_destructive`\n"
                    "- **IGBT Modules**: `avalanche_insulation_test`, `xray_die_verification`, `htrb_1000h`\n"
                    "- **Multi-Layer PCB**: `thermal_shock_cycling`, `ionic_contamination_rose`\n"
                    "- **IC / Gate Drivers**: `xray_die_verification`, `decapsulation_audit`, `burn_in_48h`\n"
                    "- **HV Capacitors & Connectors**: `high_voltage_leakage_test`, `salt_fog_corrosion_48h`"
                ),
            },
            {
                "slug": "/learning/ledger",
                "title": "Contextual Bandit Q-Learning Verification Ledger",
                "hindsight_status": hindsight_status,
                "markdown": (
                    "### Current Strategy Rankings (`Q_new = Q_old + 0.25 × (R - Q_old)`)\n"
                    + "\n".join(
                        f"- **{s['display_name']}** (`{s['strategy_id']}`): `Q = {s['q_score']:.4f}` "
                        f"({'SUPPRESSED < -0.25' if s['suppressed'] else 'ACTIVE'}, {s['update_count']} updates)"
                        for s in strategies
                    )
                    + "\n\n### Latest Engineer Feedback Events\n"
                    + "\n".join(
                        f"- `{f['event_id']}` • `{f['strategy_id']}` • reward `{f['reward']:+d}` → `Q={f['q_after']:.4f}` "
                        f"({'SIMULATED' if f['simulated'] else 'VERIFIED'})"
                        for f in recent_fb
                    )
                ),
            },
        ]


def flush_hindsight_outbox(db_path: str | Path, memory_engine: HindsightMemoryEngine) -> dict[str, int]:
    """Retry any pending Hindsight retains stored in SQLite outbox."""
    if not memory_engine.is_configured:
        return {"flushed": 0, "pending": 0}
    flushed = 0
    with db_session(db_path) as conn:
        pending = conn.execute(
            "SELECT id, operation, document_id, payload_json, attempts FROM hindsight_outbox WHERE status = 'pending' ORDER BY id ASC LIMIT 20"
        ).fetchall()
    for row in pending:
        payload = json.loads(row["payload_json"])
        res = memory_engine.retain_with_defense(
            content=json.dumps(payload, indent=2),
            document_id=row["document_id"],
            context=f"ScarTrace outbox sync ({row['operation']})",
            tags=[row["operation"], "scartrace"],
        )
        now = utc_now_iso()
        with db_session(db_path) as conn:
            if res["status"] == "RETAINED":
                conn.execute(
                    "UPDATE hindsight_outbox SET status = 'synced', attempts = ?, synced_at = ?, last_error = NULL WHERE id = ?",
                    (int(row["attempts"]) + 1, now, row["id"]),
                )
                flushed += 1
            else:
                conn.execute(
                    "UPDATE hindsight_outbox SET attempts = ?, last_error = ? WHERE id = ?",
                    (int(row["attempts"]) + 1, res.get("error", "unknown"), row["id"]),
                )
    with db_session(db_path) as conn:
        rem = conn.execute("SELECT COUNT(*) FROM hindsight_outbox WHERE status = 'pending'").fetchone()[0]
    return {"flushed": flushed, "pending": int(rem)}
