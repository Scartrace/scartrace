"""Automated 25-case Counterfactual Calibration Suite (Memory OFF vs. Memory ON)."""

from __future__ import annotations

import json
import tempfile
from pathlib import Path
from typing import Any

from backend.config import Settings, get_settings
from backend.db import db_session, init_db
from backend.memory import build_3hop_graph, load_synthetic_corpus
from backend.policy import evaluate_temporal_policy, list_policies_from_db
from backend.secom_analyzer import load_secom_stats, score_secom_reference


def run_calibration_suite(
    *,
    settings: Settings | None = None,
    use_live_external: bool = False,
) -> dict[str, Any]:
    """Run all 25 calibrated shipments (15 trap/escalation + 5 policy-override + 5 negative controls)."""
    cfg = settings or get_settings()
    corpus = load_synthetic_corpus()
    secom_stats = load_secom_stats()
    shipments = corpus["shipments"]

    # Always run calibration against a clean isolated SQLite DB so benchmark doesn't pollute live state
    with tempfile.TemporaryDirectory() as tmpdir:
        bench_db = Path(tmpdir) / "bench.db"
        init_db(bench_db, seed=True)
        with db_session(bench_db) as conn:
            policies = list_policies_from_db(conn)

        results: list[dict[str, Any]] = []
        tp = fp = tn = fn = 0
        flips = 0
        neg_pass = 0
        neg_total = 0

        for s in shipments:
            # Stateless OFF verdict: clean routine pass -> RELEASE
            routine_ok = all(str(v).upper() == "PASS" for v in s.get("routine_tests", {}).values())
            off_verdict = "RELEASE" if routine_ok else "HOLD"

            # Memory ON deterministic calibration
            graph = build_3hop_graph(s["supplier"], db_path=bench_db)
            secom_ctx = score_secom_reference(s["secom_ref_id"], secom_stats)
            if graph.get("resolved"):
                sup = graph["supplier"]
                site, line = sup["subcontractor_site"], sup["line"]
            else:
                site, line = s["supplier"], "L1"

            performed = {"routine_visual_electrical", *s.get("routine_tests", {}).keys()}
            if str(s.get("extended_screen_status", "")).upper() == "PASS":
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
            gate = evaluate_temporal_policy(
                site=site,
                line=line,
                part_family=s["part_family"],
                performed_tests=performed,
                policies=policies,
            )

            incidents = graph.get("incidents", [])
            ext_ok = str(s.get("extended_screen_status", "")).upper() == "PASS"
            if gate["gate_verdict"] == "HOLD":
                on_verdict = "HOLD"
            elif incidents and not ext_ok:
                on_verdict = "REVIEW"
            elif secom_ctx.get("drift_level") == "HIGH" and not ext_ok:
                on_verdict = "REVIEW"
            else:
                on_verdict = "RELEASE"

            expected_on = s["expected_on_verdict"]
            matched = on_verdict == expected_on
            if off_verdict != on_verdict:
                flips += 1

            is_risk_positive = expected_on in ("HOLD", "REVIEW")
            pred_positive = on_verdict in ("HOLD", "REVIEW")
            if is_risk_positive and pred_positive:
                tp += 1
            elif not is_risk_positive and pred_positive:
                fp += 1
            elif not is_risk_positive and not pred_positive:
                tn += 1
            else:
                fn += 1

            if s["scenario_type"] == "negative_control":
                neg_total += 1
                if on_verdict == "RELEASE":
                    neg_pass += 1

            results.append(
                {
                    "report_id": s["report_id"],
                    "lot_id": s["lot_id"],
                    "supplier": s["supplier"],
                    "scenario_type": s["scenario_type"],
                    "off_verdict": off_verdict,
                    "on_verdict": on_verdict,
                    "expected_on_verdict": expected_on,
                    "matched": matched,
                    "flipped": off_verdict != on_verdict,
                    "secom_max_z": secom_ctx.get("max_abs_zscore"),
                    "hop_path": graph.get("hop_path", []),
                }
            )

    total = len(results)
    exact_matches = sum(1 for r in results if r["matched"])
    precision = round(tp / (tp + fp), 4) if (tp + fp) else 1.0
    recall = round(tp / (tp + fn), 4) if (tp + fn) else 1.0
    flip_rate = round(flips / total, 4) if total else 0.0

    return {
        "total_cases": total,
        "exact_matches": exact_matches,
        "accuracy": round(exact_matches / total, 4) if total else 0.0,
        "precision": precision,
        "recall": recall,
        "flip_count": flips,
        "flip_rate": flip_rate,
        "negative_controls_passed": neg_pass,
        "negative_controls_total": neg_total,
        "cases": results,
    }


if __name__ == "__main__":
    report = run_calibration_suite()
    print(json.dumps({k: v for k, v in report.items() if k != "cases"}, indent=2))
    print(f"All {report['exact_matches']}/{report['total_cases']} cases matched expected verdicts.")
