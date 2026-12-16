"""Deterministic temporal engineering policy gate."""

from __future__ import annotations

from datetime import date
from typing import Any


def normalize_token(value: str | None) -> str:
    return (value or "").strip().lower()


def _parse_date(val: str) -> date:
    return date.fromisoformat(val[:10])


def evaluate_temporal_policy(
    *,
    site: str,
    line: str,
    part_family: str,
    performed_tests: set[str],
    policies: list[dict[str, Any]],
    as_of: date | None = None,
) -> dict[str, Any]:
    """Match normalized site + line + part_family against active, non-expired, non-superseded policies."""
    check_date = as_of or date.today()
    n_site = normalize_token(site)
    n_line = normalize_token(line)
    n_part = normalize_token(part_family)
    n_performed = {normalize_token(t) for t in performed_tests}

    matching: list[dict[str, Any]] = []
    for p in policies:
        p_site = normalize_token(p.get("site") or p.get("scope", {}).get("site"))
        p_line = normalize_token(p.get("line") or p.get("scope", {}).get("line"))
        p_part = normalize_token(p.get("part_family") or p.get("scope", {}).get("part_family"))
        if p_site == n_site and p_line == n_line and (p_part in ("*", n_part)):
            matching.append(p)

    # Any policy explicitly referenced in another matching policy's `supersedes` is superseded
    superseded_ids = {
        p.get("supersedes")
        for p in matching
        if p.get("supersedes") and normalize_token(p.get("status")) == "active"
    }

    active_policies: list[dict[str, Any]] = []
    superseded_policies: list[dict[str, Any]] = []
    expired_policies: list[dict[str, Any]] = []
    missing_tests: list[str] = []

    for p in matching:
        pid = p["id"]
        status = normalize_token(p.get("status"))
        eff_from = _parse_date(p["effective_from"])
        exp_on = _parse_date(p["expires_on"])

        if status == "superseded" or pid in superseded_ids:
            superseded_policies.append(p)
            continue
        if status == "expired" or check_date > exp_on or check_date < eff_from:
            expired_policies.append(p)
            continue
        if status == "active":
            active_policies.append(p)
            req = normalize_token(p["required_test"])
            if req and req not in n_performed:
                missing_tests.append(p["required_test"])

    gate_verdict = "HOLD" if missing_tests else "PASS"

    return {
        "gate_verdict": gate_verdict,
        "active_policies": active_policies,
        "superseded_policies": superseded_policies,
        "expired_policies": expired_policies,
        "missing_required_tests": missing_tests,
        "active_policy": active_policies[0] if active_policies else None,
        "superseded_policy": superseded_policies[0] if superseded_policies else None,
    }


def list_policies_from_db(conn: Any) -> list[dict[str, Any]]:
    rows = conn.execute("SELECT * FROM policies ORDER BY id ASC").fetchall()
    return [dict(r) for r in rows]


def register_policy_in_db(
    conn: Any,
    *,
    policy_id: str,
    title: str,
    site: str,
    line: str,
    part_family: str,
    required_test: str,
    supersedes_id: str | None,
    approved_by: str,
    effective_from: str,
    expires_on: str,
    created_at: str,
) -> dict[str, Any]:
    if supersedes_id:
        conn.execute(
            "UPDATE policies SET status = 'superseded' WHERE id = ?",
            (supersedes_id,),
        )
    conn.execute(
        """
        INSERT OR REPLACE INTO policies (
            id, title, effective_from, expires_on, site, line,
            part_family, required_test, supersedes, approved_by, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
        """,
        (
            policy_id,
            title,
            effective_from,
            expires_on,
            site,
            line,
            part_family,
            required_test,
            supersedes_id,
            approved_by,
            created_at,
        ),
    )
    row = conn.execute("SELECT * FROM policies WHERE id = ?", (policy_id,)).fetchone()
    return dict(row)
