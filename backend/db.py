"""SQLite relational store, seed initialization, and Hindsight retry outbox."""

from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

_WAL_LOCK = threading.Lock()
_WAL_INITIALIZED: set[str] = set()

ROOT_DIR = Path(__file__).resolve().parent.parent
SYNTH_DIR = ROOT_DIR / "data" / "synthetic"

DEFAULT_STRATEGIES = [
    (
        "provenance_audit",
        "Provenance Audit",
        "Trace multi-hop distributor-to-subcontractor lot genealogy & CoC chain.",
        0.000,
    ),
    (
        "xray_microscopy",
        "X-Ray Microscopy",
        "Non-destructive die-attach void & wire-bond integrity imaging.",
        0.000,
    ),
    (
        "supplier_site_check",
        "Supplier Site Check",
        "Targeted line-level audit and wafer process drift verification.",
        0.000,
    ),
    (
        "thermal_chamber_spotcheck",
        "Thermal Chamber Spot-Check",
        "Accelerated 24h/72h thermal cycling sample stress validation.",
        0.000,
    ),
    (
        "decapsulation_analysis",
        "Decapsulation Analysis",
        "Destructive package decapsulation & counterfeit die-marking check.",
        0.000,
    ),
]


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_connection(db_path: str | Path) -> sqlite3.Connection:
    resolved = str(Path(db_path).resolve())
    conn = sqlite3.connect(resolved, timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=15000;")
    conn.execute("PRAGMA temp_store=MEMORY;")
    conn.execute("PRAGMA foreign_keys=ON;")
    if resolved not in _WAL_INITIALIZED:
        with _WAL_LOCK:
            if resolved not in _WAL_INITIALIZED:
                conn.execute("PRAGMA journal_mode=WAL;")
                conn.execute("PRAGMA synchronous=NORMAL;")
                _WAL_INITIALIZED.add(resolved)
    return conn


@contextmanager
def db_session(db_path: str | Path, *, immediate: bool = False) -> Iterator[sqlite3.Connection]:
    conn = get_connection(db_path)
    try:
        if immediate:
            conn.isolation_level = None
            conn.execute("BEGIN IMMEDIATE;")
        yield conn
        if immediate:
            conn.execute("COMMIT;")
        else:
            conn.commit()
    except Exception:
        if immediate:
            try:
                conn.execute("ROLLBACK;")
            except sqlite3.OperationalError:
                pass
        else:
            conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: str | Path, seed: bool = True) -> None:
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    with db_session(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS policies (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                effective_from TEXT NOT NULL,
                expires_on TEXT NOT NULL,
                site TEXT NOT NULL,
                line TEXT NOT NULL,
                part_family TEXT NOT NULL,
                required_test TEXT NOT NULL,
                supersedes TEXT,
                approved_by TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS strategy_weights (
                strategy_id TEXT PRIMARY KEY,
                display_name TEXT NOT NULL,
                description TEXT NOT NULL,
                q_score REAL NOT NULL DEFAULT 0.0,
                update_count INTEGER NOT NULL DEFAULT 0,
                suppressed INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS feedback_events (
                event_id TEXT PRIMARY KEY,
                decision_id TEXT NOT NULL,
                strategy_id TEXT NOT NULL,
                reward INTEGER NOT NULL,
                q_before REAL NOT NULL,
                q_after REAL NOT NULL,
                rationale TEXT NOT NULL,
                actor TEXT NOT NULL,
                simulated INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS decisions (
                decision_id TEXT PRIMARY KEY,
                report_id TEXT NOT NULL,
                lot_id TEXT NOT NULL,
                input_hash TEXT NOT NULL,
                off_verdict TEXT NOT NULL,
                on_raw_verdict TEXT NOT NULL,
                on_gate_verdict TEXT NOT NULL,
                human_override_verdict TEXT,
                human_reviewer TEXT,
                created_at TEXT NOT NULL,
                payload_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS hindsight_outbox (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                operation TEXT NOT NULL,
                bank_id TEXT NOT NULL,
                document_id TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                attempts INTEGER NOT NULL DEFAULT 0,
                last_error TEXT,
                created_at TEXT NOT NULL,
                synced_at TEXT
            );
            """
        )

        if seed:
            _seed_policies(conn)
            _seed_strategies_and_outcomes(conn)


def _seed_policies(conn: sqlite3.Connection) -> None:
    count = conn.execute("SELECT COUNT(*) FROM policies").fetchone()[0]
    if count > 0:
        return
    policies_file = SYNTH_DIR / "policies.json"
    if not policies_file.exists():
        return
    policies: list[dict[str, Any]] = json.loads(policies_file.read_text(encoding="utf-8"))
    now = utc_now_iso()
    for p in policies:
        scope = p.get("scope", {})
        conn.execute(
            """
            INSERT INTO policies (
                id, title, effective_from, expires_on, site, line,
                part_family, required_test, supersedes, approved_by, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                p["id"],
                p.get("title", p["id"]),
                p["effective_from"],
                p["expires_on"],
                scope.get("site", ""),
                scope.get("line", ""),
                scope.get("part_family", ""),
                p["required_test"],
                p.get("supersedes"),
                p.get("approved_by", "Engineering Board"),
                p.get("status", "active"),
                now,
            ),
        )


def _seed_strategies_and_outcomes(conn: sqlite3.Connection) -> None:
    count = conn.execute("SELECT COUNT(*) FROM strategy_weights").fetchone()[0]
    now = utc_now_iso()
    if count == 0:
        for sid, name, desc, q_init in DEFAULT_STRATEGIES:
            conn.execute(
                """
                INSERT INTO strategy_weights (
                    strategy_id, display_name, description, q_score, update_count, suppressed, updated_at
                ) VALUES (?, ?, ?, ?, 0, 0, ?)
                """,
                (sid, name, desc, q_init, now),
            )

    ev_count = conn.execute("SELECT COUNT(*) FROM feedback_events").fetchone()[0]
    outcomes_file = SYNTH_DIR / "outcomes.json"
    if ev_count == 0 and outcomes_file.exists():
        outcomes: list[dict[str, Any]] = json.loads(outcomes_file.read_text(encoding="utf-8"))
        for ev in outcomes:
            sid = ev["strategy_id"]
            row = conn.execute(
                "SELECT q_score, update_count FROM strategy_weights WHERE strategy_id = ?",
                (sid,),
            ).fetchone()
            if row is None:
                continue
            q_before = float(row["q_score"])
            r = int(ev["reward"])
            q_after = round(q_before + 0.25 * (float(r) - q_before), 6)
            suppressed = 1 if q_after < -0.25 else 0
            conn.execute(
                """
                UPDATE strategy_weights
                SET q_score = ?, update_count = ?, suppressed = ?, updated_at = ?
                WHERE strategy_id = ?
                """,
                (q_after, int(row["update_count"]) + 1, suppressed, now, sid),
            )
            conn.execute(
                """
                INSERT INTO feedback_events (
                    event_id, decision_id, strategy_id, reward, q_before, q_after,
                    rationale, actor, simulated, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ev["event_id"],
                    ev["decision_id"],
                    sid,
                    r,
                    q_before,
                    q_after,
                    ev.get("rationale", ""),
                    ev.get("actor", "qa_seed_ledger"),
                    1 if ev.get("simulated", True) else 0,
                    now,
                ),
            )
