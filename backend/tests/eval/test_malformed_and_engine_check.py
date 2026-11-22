"""The adversarial malformed-column tables, the simulated-engine write-back metric and the paper-table generator."""

from __future__ import annotations

import json
import logging

import pandas as pd

from eval import paper_tables
from eval.metrics import engine_check, malformed
from eval.systems import run_pipeline


def test_each_malformed_table_carries_its_one_defect() -> None:
    tables = malformed.malformed_tables()

    assert set(tables) == {"text_revenue", "blank_profit", "near_duplicate", "vanishing"}
    text, _ = tables["text_revenue"]
    assert text["revenue"].map(lambda v: not str(v).replace(".", "", 1).isdigit()).mean() >= 0.6  # mostly text
    blank, _ = tables["blank_profit"]
    assert (blank["profit"] == "").mean() >= 0.7
    dup, _ = tables["near_duplicate"]
    assert {"total_sales", "Total Sales"} <= set(dup.columns)
    vanishing, gone = tables["vanishing"]
    assert gone in vanishing.columns


def test_the_export_table_for_the_vanishing_case_lacks_the_column() -> None:
    frame, gone = malformed.malformed_tables()["vanishing"]
    logging.disable(logging.INFO)
    run = run_pipeline(frame, "x.csv", "full")

    rows = malformed.malformed_rows("full", "vanishing", run, frame, gone)

    revenue = [r for r in rows if "revenue" in r["formula"]]
    assert revenue and not any(r["valid"] for r in revenue)
    assert any("missing column" in r["problem"] for r in revenue)


def test_a_correct_engine_refuses_nothing_and_a_stale_one_is_refused() -> None:
    logging.disable(logging.INFO)
    frame = pd.DataFrame({"qty": range(1, 201), "amount": [float(i) * 1.5 for i in range(1, 201)], "order_date": pd.date_range("2024-01-01", periods=200).strftime("%Y-%m-%d")})
    run = run_pipeline(frame, "sales.csv", "full")

    rows = engine_check.engine_rows("t", run, frame)
    summary = {s["divergence"]: s for s in engine_check.summarize(rows)}

    assert rows, "the pipeline proposed no KPI to check"
    assert summary["control"]["refused"] == 0 and summary["control"]["wrong_without_check"] == 0
    assert summary["stale_rows"]["wrong_without_check"] > 0
    assert summary["stale_rows"]["wrong_with_check"] == 0


def test_paper_tables_come_from_the_csvs_and_name_their_averaging(tmp_path) -> None:
    tables, numbers = paper_tables.build(paper_tables.RESULTS)

    assert "table_classifier_25" in tables and "table_nonsense" in tables
    counts = numbers["classifier_25_datasets"]
    assert counts["non-additive"]["columns"] == counts["non-additive"]["refused"] + counts["non-additive"]["not_refused"]
    assert numbers["datasets"] == 25
    json.dumps(numbers, default=float)  # serialisable
