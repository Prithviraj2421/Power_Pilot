"""Adversarial table: numeric columns that must never be added up, next to ones that must.

``unit_price, discount_pct, rating, stock_on_hand, phone, pincode, invoice_no`` sit beside ``amount, qty``. Whatever the
domain says, PowerPilot must never emit a SUM over a per-item or identifier column, and must total the stock at its last date.
"""

from __future__ import annotations

import pytest

from app.common.enums import DatasetDomain
from app.common.powerbi_names import dax_references
from app.intelligence.kpi.ir import Op
from app.intelligence.kpi.transform import measures_of
from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline

from tests.kpi.dax_oracle import evaluate_dax
from tests.kpi.nonsense_data import TRUTH, nonsense_frame
from tests.kpi.test_dax_pandas_agreement import agree, rows_of

MUST_NOT_SUM = {c for c, k in TRUTH.items() if k in ("non_additive", "identifier")}


@pytest.fixture(scope="module", params=[None, "retail", "unknown", "finance"], ids=["detected", "retail", "unknown", "finance"])
def report(request):
    df = nonsense_frame()
    execution = PowerPilotIntelligencePipeline().execute(df, "shop.csv", domain_override=request.param)
    return execution.result.kpi_report, df


def test_no_emitted_kpi_ever_sums_a_non_additive_or_identifier_column(report) -> None:
    kpis, _ = report
    assert kpis.all_kpis, "the table must yield KPIs, or this test proves nothing"
    for kpi in kpis.all_kpis:
        for measure in measures_of(kpi.expression):
            assert not (measure.op is Op.SUM and measure.column in MUST_NOT_SUM), (kpi.name, kpi.formula)


def test_the_dax_text_is_checked_too_not_just_the_expression(report) -> None:
    kpis, _ = report
    for kpi in kpis.all_kpis:
        for function in ("SUM(",):
            for chunk in kpi.formula.split(function)[1:]:
                column = dax_references(function + chunk.split(")")[0] + ")")[0][1]
                assert column not in MUST_NOT_SUM, (kpi.name, kpi.formula)


def test_every_emitted_kpi_is_verified_sensible_and_traced(report) -> None:
    kpis, _ = report
    for kpi in kpis.all_kpis:
        assert kpi.verified and kpi.sensible
        assert kpi.trace is not None and kpi.question, kpi.name


def test_a_domain_free_run_uses_the_right_aggregation_for_every_column() -> None:
    df = nonsense_frame()
    result = PowerPilotIntelligencePipeline().execute(df, "shop.csv", domain_override="unknown").result
    by_formula = {k.formula for k in result.kpi_report.all_kpis}
    assert "AVERAGE('shop'[unit_price])" in by_formula
    assert "AVERAGE('shop'[rating])" in by_formula
    assert "AVERAGE('shop'[discount_pct])" in by_formula
    assert "SUM('shop'[amount])" in by_formula and "SUM('shop'[qty])" in by_formula
    for label in ("phone", "pincode", "invoice_no"):
        assert f"SUM('shop'[{label}])" not in by_formula and f"AVERAGE('shop'[{label}])" not in by_formula


def test_the_stock_is_taken_at_its_last_date_not_summed_over_every_day() -> None:
    df = nonsense_frame()
    result = PowerPilotIntelligencePipeline().execute(df, "shop.csv", domain_override="unknown").result
    stock = next(k for k in result.kpi_report.all_kpis if "stock_on_hand" in k.formula)
    assert "LASTNONBLANK" in stock.formula
    last_day = df["date"].max()
    expected = df.loc[df["date"] == last_day, "stock_on_hand"].sum()
    assert stock.computed_value == pytest.approx(expected)
    assert stock.computed_value != pytest.approx(df["stock_on_hand"].sum())
    # and the independent DAX evaluator agrees with the number shown
    cleaned = df[["date", "stock_on_hand"]]
    assert agree(stock.computed_value, evaluate_dax(stock.formula.replace("'shop'", "'shop'"), rows_of(cleaned)))


def test_the_resolver_names_every_refused_column_with_its_reason() -> None:
    result = PowerPilotIntelligencePipeline().execute(nonsense_frame(), "shop.csv", domain_override="retail").result
    revenue = next(k for k in result.kpi_report.all_kpis if k.name == "Total Sales Revenue")
    decision = next(d for d in revenue.trace.roles if d.role == "revenue")
    assert decision.chosen == "amount"
    refused = {c.column: c.rejected.code for c in decision.considered if c.rejected}
    for column in ("unit_price", "discount_pct", "rating", "phone", "pincode", "invoice_no"):
        assert refused[column] == "skip.not_summable", column


def test_the_detector_alone_would_have_called_unit_price_revenue() -> None:
    """Why the resolver needs the additivity class: the entity detector tags any positive number as revenue."""
    from app.intelligence.entity_detector import EntityDetector
    from app.intelligence.schema.schema_analyzer import SchemaAnalyzer

    df = nonsense_frame()
    profile = SchemaAnalyzer().analyze(df, dataset_name="shop.csv")
    kinds = {e.column_name: e.entity_type for e in EntityDetector().detect(profile, df)}
    assert str(kinds.get("unit_price")) == "revenue" or str(kinds.get("rating")) == "revenue" or str(kinds.get("discount_pct")) == "revenue"


# --- found by the benchmark: a "date" of month names is not a time axis ------------------------------------------------------


def _clients(date_column_values):
    import numpy as np
    import pandas as pd

    rng = np.random.default_rng(4)
    n = 400
    return pd.DataFrame(
        {
            "client": [f"C{i:04d}" for i in range(n)],
            "balance": rng.integers(0, 3_000, n),  # repeats, as real balances do (all-different whole numbers would read as ids)
            "age": rng.integers(18, 80, n),
            "month": [date_column_values[i % len(date_column_values)] for i in range(n)],
        }
    )


def test_month_names_without_a_year_are_not_a_time_axis_so_a_balance_is_not_rewritten_to_a_last_value() -> None:
    """The benchmark's independent evaluator disagreed on the bank data: `month` holds "may", "jun"... which the schema analyser types as
    a date. "The latest month" of those is not a date, and the exported DAX would order the text alphabetically."""
    df = _clients(["may", "jun", "jul", "aug", "nov"])
    result = PowerPilotIntelligencePipeline().execute(df, "bank.csv", domain_override="unknown").result
    formulas = {k.formula for k in result.kpi_report.all_kpis}
    assert not any("LASTNONBLANK" in f for f in formulas), formulas
    assert "SUM('bank'[balance])" in formulas  # one snapshot of clients: adding them is fine


def test_a_real_date_column_still_gets_the_last_value() -> None:
    df = _clients(["2024-01-31", "2024-02-29", "2024-03-31"])
    result = PowerPilotIntelligencePipeline().execute(df, "bank.csv", domain_override="unknown").result
    assert any("LASTNONBLANK" in k.formula for k in result.kpi_report.all_kpis)


def test_the_calendar_date_check() -> None:
    import pandas as pd

    from app.intelligence.kpi.additivity import is_calendar_date

    assert is_calendar_date(pd.Series(pd.to_datetime(["2024-01-01"])))
    for good in (["2024-01-31", "2024-02-29"], ["31/01/2024", "01/02/2024"], ["1/2/24", "3/4/24"], ["Jan 5, 2024", "Feb 6, 2024"]):
        assert is_calendar_date(pd.Series(good)), good
    for bad in (["may", "jun", "jul"], ["Q1", "Q2"], ["Monday", "Tuesday"], [None, None]):
        assert not is_calendar_date(pd.Series(bad, dtype="object")), bad
