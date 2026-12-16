"""Tests for deterministic temporal policy gate & 3-hop resolution."""

from datetime import date
from pathlib import Path

from backend.db import db_session, init_db
from backend.policy import evaluate_temporal_policy, list_policies_from_db, register_policy_in_db


def test_superseded_policy_cannot_waive_active_screen(tmp_path: Path) -> None:
    db_file = tmp_path / "test_policy.db"
    init_db(db_file, seed=True)
    with db_session(db_file) as conn:
        policies = list_policies_from_db(conn)

    res = evaluate_temporal_policy(
        site="DeltaPack Penang",
        line="L3",
        part_family="MOSFET",
        performed_tests={"routine_visual_electrical"},
        policies=policies,
        as_of=date(2026, 12, 18),
    )
    assert res["gate_verdict"] == "HOLD"
    assert res["active_policy"]["id"] == "POL-002"
    assert res["superseded_policy"]["id"] == "POL-001"
    assert "72h_thermal_stress_screen" in res["missing_required_tests"]


def test_expired_waiver_is_ignored_and_active_gate_enforced(tmp_path: Path) -> None:
    db_file = tmp_path / "test_expired.db"
    init_db(db_file, seed=True)
    with db_session(db_file) as conn:
        policies = list_policies_from_db(conn)

    res = evaluate_temporal_policy(
        site="NovaChip Suzhou",
        line="L2",
        part_family="MOSFET",
        performed_tests={"routine_visual_electrical"},
        policies=policies,
        as_of=date(2026, 12, 18),
    )
    assert res["gate_verdict"] == "HOLD"
    assert res["active_policy"]["id"] == "POL-004"
    assert any(p["id"] == "POL-003" for p in res["superseded_policies"] + res["expired_policies"])


def test_live_policy_registration_supersedes_prior_rule(tmp_path: Path) -> None:
    db_file = tmp_path / "test_live_pol.db"
    init_db(db_file, seed=True)
    with db_session(db_file) as conn:
        register_policy_in_db(
            conn,
            policy_id="POL-999",
            title="Emergency X-Ray Gate",
            site="SiliconMint Austin",
            line="L1",
            part_family="MOSFET",
            required_test="xray_die_verification",
            supersedes_id=None,
            approved_by="VP Quality",
            effective_from="2026-12-01",
            expires_on="2027-12-31",
            created_at="2026-12-18T10:00:00Z",
        )
        policies = list_policies_from_db(conn)

    res = evaluate_temporal_policy(
        site="SiliconMint Austin",
        line="L1",
        part_family="MOSFET",
        performed_tests={"routine_visual_electrical"},
        policies=policies,
        as_of=date(2026, 12, 18),
    )
    assert res["gate_verdict"] == "HOLD"
    assert res["active_policy"]["id"] == "POL-999"
