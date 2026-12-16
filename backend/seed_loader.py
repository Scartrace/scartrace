"""Seed all synthetic records + SECOM stats + Knowledge Pages into Hindsight Cloud."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from backend.config import get_settings
from backend.db import init_db
from backend.memory import HindsightMemoryEngine, flush_hindsight_outbox, load_synthetic_corpus

ROOT_DIR = Path(__file__).resolve().parent.parent


def seed_hindsight_bank() -> dict[str, Any]:
    settings = get_settings()
    init_db(settings.scartrace_db_path, seed=True)
    engine = HindsightMemoryEngine(settings)

    if not engine.is_configured:
        return {
            "status": "MEMORY_UNAVAILABLE",
            "detail": "HINDSIGHT_API_KEY is not set in .env; SQLite is seeded, Hindsight Cloud skipped.",
        }

    bank_res = engine.ensure_bank_configured()
    corpus = load_synthetic_corpus()
    items: list[dict[str, Any]] = []

    for sup in corpus["suppliers"]:
        items.append(
            {
                "content": (
                    f"Supplier {sup['supplier_id']} ({sup['name']}) is owned by holding company {sup['parent_holding']}. "
                    f"Distributor aliases: {', '.join(sup['aliases'])}. "
                    f"Operates subcontractor site {sup['subcontractor_site']} line {sup['line']} "
                    f"(risk tier: {sup['risk_tier']}, valid from {sup['valid_from']})."
                ),
                "document_id": f"sup-{sup['supplier_id']}",
                "context": "3-hop corporate ownership and distributor alias graph",
                "tags": ["supplier", "3hop-graph", sup["supplier_id"]],
            }
        )

    for inc in corpus["incidents"]:
        items.append(
            {
                "content": (
                    f"Verified SCAR incident {inc['id']} on {inc['occurred_on']} at {inc['site']} line {inc['line']} "
                    f"for {inc['part_family']}. Failed test: {inc['failed_test']}. Root cause: {inc['root_cause']}. "
                    f"Financial exposure: INR {inc['financial_exposure_inr']}."
                ),
                "document_id": f"scar-{inc['id']}",
                "context": "Verified Supplier Corrective Action Request (SCAR)",
                "tags": ["scar", "incident", inc["id"], inc["part_family"]],
            }
        )

    for pol in corpus["policies"]:
        scope = pol["scope"]
        items.append(
            {
                "content": (
                    f"Engineering quality policy {pol['id']} ({pol['status'].upper()}): {pol['title']}. "
                    f"Scope: {scope['site']} line {scope['line']} part family {scope['part_family']}. "
                    f"Required test: {pol['required_test']}. Effective {pol['effective_from']} to {pol['expires_on']}. "
                    f"Supersedes: {pol.get('supersedes') or 'none'}. Approved by {pol['approved_by']}."
                ),
                "document_id": f"pol-{pol['id']}",
                "context": "Temporal engineering quality directive",
                "tags": ["policy", pol["id"], pol["status"]],
            }
        )

    for out in corpus["outcomes"]:
        items.append(
            {
                "content": (
                    f"Seeded QA feedback {out['event_id']} for decision {out['decision_id']}: "
                    f"strategy {out['strategy_id']} received reward {out['reward']:+d}. "
                    f"Rationale: {out['rationale']} (simulated={out['simulated']})."
                ),
                "document_id": f"outcome-{out['event_id']}",
                "context": "Contextual bandit strategy feedback ledger",
                "tags": ["outcome", "q-learning", out["strategy_id"]],
            }
        )

    batch_res = engine.retain_batch_with_defense(items, batch_size=20)
    pages = engine.sync_knowledge_pages()
    outbox = flush_hindsight_outbox(settings.scartrace_db_path, engine)

    return {
        "status": "SEEDED" if batch_res["status"] == "RETAINED" else batch_res["status"],
        "bank": bank_res.get("bank_id"),
        "retained_count": batch_res["retained"],
        "total_items": len(items),
        "knowledge_pages": pages,
        "outbox": outbox,
        "errors": batch_res["errors"][:5],
    }


if __name__ == "__main__":
    print(json.dumps(seed_hindsight_bank(), indent=2))
