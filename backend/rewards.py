"""Contextual bandit Q-learning engine with idempotent SQLite updates and outbox."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from backend.db import db_session, utc_now_iso

LEARNING_RATE = 0.25
SUPPRESSION_THRESHOLD = -0.25


class DuplicateEventError(Exception):
    """Raised when feedback with an already-processed event_id is submitted."""


class UnknownStrategyError(Exception):
    """Raised when feedback targets a strategy_id that is not registered."""


def get_strategies(db_path: str | Path) -> list[dict[str, Any]]:
    with db_session(db_path) as conn:
        rows = conn.execute(
            """
            SELECT strategy_id, display_name, description, q_score, update_count, suppressed, updated_at
            FROM strategy_weights
            ORDER BY suppressed ASC, q_score DESC, strategy_id ASC
            """
        ).fetchall()
    return [
        {
            "strategy_id": r["strategy_id"],
            "display_name": r["display_name"],
            "description": r["description"],
            "q_score": round(float(r["q_score"]), 4),
            "update_count": int(r["update_count"]),
            "suppressed": bool(r["suppressed"]),
            "updated_at": r["updated_at"],
        }
        for r in rows
    ]


def get_recent_feedback(db_path: str | Path, limit: int = 25) -> list[dict[str, Any]]:
    with db_session(db_path) as conn:
        rows = conn.execute(
            """
            SELECT event_id, decision_id, strategy_id, reward, q_before, q_after,
                   rationale, actor, simulated, created_at
            FROM feedback_events
            ORDER BY rowid DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [dict(r) for r in rows]


def apply_feedback(
    db_path: str | Path,
    *,
    decision_id: str,
    event_id: str,
    strategy_id: str,
    reward: int,
    rationale: str,
    actor: str = "qa_engineer",
    simulated: bool = True,
    bank_id: str = "scartrace-prod",
) -> dict[str, Any]:
    """Atomically update Q-score (`Q_new = Q_old + 0.25 * (R - Q_old)`), prevent duplicate event_id, and enqueue outbox."""
    if reward not in (-1, 0, 1):
        raise ValueError("reward must be -1, 0, or 1")

    now = utc_now_iso()
    with db_session(db_path, immediate=True) as conn:
        existing = conn.execute(
            "SELECT event_id FROM feedback_events WHERE event_id = ?",
            (event_id,),
        ).fetchone()
        if existing is not None:
            raise DuplicateEventError(f"Duplicate feedback event_id: {event_id}")

        strat = conn.execute(
            "SELECT q_score, update_count FROM strategy_weights WHERE strategy_id = ?",
            (strategy_id,),
        ).fetchone()
        if strat is None:
            raise UnknownStrategyError(f"Unknown strategy_id: {strategy_id}")

        q_before = round(float(strat["q_score"]), 6)
        q_after = round(q_before + LEARNING_RATE * (float(reward) - q_before), 6)
        suppressed = 1 if q_after < SUPPRESSION_THRESHOLD else 0

        conn.execute(
            """
            UPDATE strategy_weights
            SET q_score = ?, update_count = ?, suppressed = ?, updated_at = ?
            WHERE strategy_id = ?
            """,
            (q_after, int(strat["update_count"]) + 1, suppressed, now, strategy_id),
        )

        conn.execute(
            """
            INSERT INTO feedback_events (
                event_id, decision_id, strategy_id, reward, q_before, q_after,
                rationale, actor, simulated, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                event_id,
                decision_id,
                strategy_id,
                int(reward),
                q_before,
                q_after,
                rationale,
                actor,
                1 if simulated else 0,
                now,
            ),
        )

        outbox_payload = {
            "event_id": event_id,
            "decision_id": decision_id,
            "strategy_id": strategy_id,
            "reward": reward,
            "q_before": q_before,
            "q_after": q_after,
            "rationale": rationale,
            "actor": actor,
            "simulated": simulated,
            "timestamp": now,
        }
        cur = conn.execute(
            """
            INSERT INTO hindsight_outbox (operation, bank_id, document_id, payload_json, status, created_at)
            VALUES ('retain_feedback', ?, ?, ?, 'pending', ?)
            """,
            (bank_id, f"feedback-{event_id}", json.dumps(outbox_payload), now),
        )
        outbox_id = cur.lastrowid

    return {
        "event_id": event_id,
        "decision_id": decision_id,
        "strategy_id": strategy_id,
        "reward": reward,
        "q_before": round(q_before, 4),
        "q_after": round(q_after, 4),
        "suppressed": bool(suppressed),
        "simulated": simulated,
        "outbox_id": outbox_id,
    }
