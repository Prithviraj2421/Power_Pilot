"""The calibration script: bins, ECE, accuracy split by the ambiguity flag, and the diagram it writes."""

from __future__ import annotations

import json

import pandas as pd
import pytest

from scripts import calibration


def test_reliability_bins_report_confidence_and_accuracy_per_bin() -> None:
    bins = calibration.reliability_bins([0.95, 0.9, 0.55, 0.52, 1.0], [True, True, False, True, True], bins=10)
    by_low = {round(b.low, 1): b for b in bins}

    assert by_low[0.9].count == 3 and by_low[0.9].accuracy == 1.0  # 0.95, 0.9 and exactly 1.0 (last bin)
    assert by_low[0.5].count == 2 and by_low[0.5].accuracy == 0.5 and by_low[0.5].confidence == pytest.approx(0.535)
    assert all(b.count > 0 for b in bins)  # empty bins are left out


def test_summary_has_accuracy_ece_and_the_split_by_ambiguity() -> None:
    rows = [
        {"truth": "revenue", "predicted": "revenue", "confidence": 0.9, "ambiguous": False},
        {"truth": "revenue", "predicted": "revenue", "confidence": 0.9, "ambiguous": False},
        {"truth": "cost", "predicted": "revenue", "confidence": 0.5, "ambiguous": True},
        {"truth": "unknown", "predicted": "revenue", "confidence": 0.5, "ambiguous": True},
    ]
    s = calibration.summarise(rows, bins=10)

    assert s["n"] == 4 and s["accuracy"] == 0.5 and s["ambiguous"] == 2
    assert s["accuracy_when_ambiguous"] == 0.0 and s["accuracy_when_not_ambiguous"] == 1.0
    assert s["ece"] == pytest.approx((2 / 4) * abs(1.0 - 0.9) + (2 / 4) * abs(0.0 - 0.5))
    assert calibration.summarise([], 10) == {"n": 0}


def test_end_to_end_on_a_tiny_labelled_folder(tmp_path) -> None:
    labels, data, out = tmp_path / "labels", tmp_path / "data", tmp_path / "out"
    labels.mkdir()
    data.mkdir()
    frame = pd.DataFrame(
        {"order_date": pd.date_range("2024-01-01", periods=30).strftime("%Y-%m-%d"), "region": ["North", "South", "East"] * 10,
         "sales_amount": [100.0 + (i * 37) % 91 for i in range(30)]}
    )
    frame.to_csv(data / "tiny.csv", index=False)
    (labels / "tiny.json").write_text(
        json.dumps({"id": "tiny", "domain": "retail", "columns": {"order_date": "date", "region": "region", "sales_amount": "revenue"}, "kpis": []}),
        encoding="utf-8",
    )
    (labels / "missing_data.json").write_text(json.dumps({"id": "missing_data", "domain": "hr", "columns": {"a": "unknown"}}), encoding="utf-8")

    code = calibration.main(["--labels", str(labels), "--data", str(data), "--out", str(out), "--bins", "10"])

    assert code == 0
    summary = json.loads((out / "calibration.json").read_text(encoding="utf-8"))
    assert summary["Column semantic types"]["n"] == 3 and summary["Dataset domain"]["n"] == 1  # the dataset with no data is skipped
    assert summary["Column semantic types"]["accuracy"] > 0.6
    bins = pd.read_csv(out / "bins.csv")
    assert {"what", "low", "high", "count", "confidence", "accuracy"} <= set(bins.columns)
    png = (out / "reliability.png").read_bytes()
    assert png[:8] == b"\x89PNG\r\n\x1a\n" and len(png) > 10_000


def test_an_empty_folder_is_an_error_not_an_empty_diagram(tmp_path) -> None:
    (tmp_path / "labels").mkdir()
    assert calibration.main(["--labels", str(tmp_path / "labels"), "--data", str(tmp_path), "--out", str(tmp_path / "o")]) == 1
    assert not (tmp_path / "o" / "reliability.png").exists()
