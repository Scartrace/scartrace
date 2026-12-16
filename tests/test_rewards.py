"""Tests for contextual bandit Q-learning, idempotency, suppression, and SQLite concurrency."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from backend.db import db_session, init_db
from backend.rewards import DuplicateEventError, apply_feedback, get_strategies


def test_q_score_mutation_and_duplicate_block(tmp_path: Path) -> None:
    db_file = tmp_path / "test_rewards.db"
    init_db(db_file, seed=True)

    # First +1 on provenance_audit must climb 0.000 -> 0.250
    res = apply_feedback(
        db_file,
        decision_id="DEC-TEST-1",
        event_id="EVT-UNIQ-001",
        strategy_id="provenance_audit",
        reward=1,
        rationale="Verified multi-hop alias trace",
        simulated=True,
    )
    assert res["q_before"] == 0.0
    assert res["q_after"] == 0.25

    # Duplicate event_id must be rejected
    with pytest.raises(DuplicateEventError):
        apply_feedback(
            db_file,
            decision_id="DEC-TEST-1",
            event_id="EVT-UNIQ-001",
            strategy_id="provenance_audit",
            reward=1,
            rationale="Replay attack",
            simulated=True,
        )

    # Persistence check across fresh read
    strategies = {s["strategy_id"]: s for s in get_strategies(db_file)}
    assert strategies["provenance_audit"]["q_score"] == 0.25
    assert strategies["decapsulation_analysis"]["suppressed"] is True

    # Outbox item queued
    with db_session(db_file) as conn:
        pending = conn.execute("SELECT COUNT(*) FROM hindsight_outbox WHERE status = 'pending'").fetchone()[0]
        assert pending == 1


def test_concurrent_feedback_writes(tmp_path: Path) -> None:
    db_file = tmp_path / "test_conc.db"
    init_db(db_file, seed=True)

    def worker(idx: int) -> float:
        out = apply_feedback(
            db_file,
            decision_id=f"DEC-{idx}",
            event_id=f"EVT-CONC-{idx}",
            strategy_id="provenance_audit",
            reward=1,
            rationale="Concurrent test",
        )
        return out["q_after"]

    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(worker, range(6)))

    assert len(results) == 6
    strategies = {s["strategy_id"]: s for s in get_strategies(db_file)}
    assert strategies["provenance_audit"]["update_count"] == 6
