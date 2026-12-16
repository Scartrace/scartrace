"""Tests for UCI SECOM statistical profiling and real-time drift scoring."""

from backend.secom_analyzer import load_secom_stats, score_secom_reference, score_uploaded_sensor_csv


def test_secom_stats_profile_loaded() -> None:
    stats = load_secom_stats()
    assert stats["total_rows"] == 1567
    assert stats["total_sensors"] == 590
    assert len(stats["top_sensors"]) == 30
    assert len(stats["sample_rows"]) == 25


def test_secom_drift_scoring() -> None:
    stats = load_secom_stats()
    fail_row = next(r for r in stats["sample_rows"] if r["label"] == "fail")
    pass_row = next(r for r in stats["sample_rows"] if r["label"] == "pass")

    fail_ctx = score_secom_reference(fail_row["secom_ref_id"], stats)
    pass_ctx = score_secom_reference(pass_row["secom_ref_id"], stats)
    assert fail_ctx["max_abs_zscore"] > pass_ctx["max_abs_zscore"]

    # CSV upload scoring
    top_sensor = stats["top_sensors"][0]
    outlier_val = top_sensor["mean"] + 4.5 * top_sensor["std"]
    csv_data = f"lot_id,{top_sensor['sensor_id']}\nTEST-CSV,{outlier_val}\n"
    scored = score_uploaded_sensor_csv(csv_data, stats)
    assert scored["drift_level"] == "HIGH"
    assert scored["max_abs_zscore"] >= 4.0
