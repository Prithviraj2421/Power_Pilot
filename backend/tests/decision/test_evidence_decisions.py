"""Decisions rest only on numbers computed from the data. The old plugins stated "+12% Gross Margin Expansion", "85% probability of success" and
"+$140k Incremental Quarterly Revenue" for every retail table whatever it held: not one of those numbers was computed."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from app.intelligence.decision.evidence import concentration, kpi_movements
from app.intelligence.decision.plugins import DECISION_ENGINE_REGISTRY
from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline

INVENTED = ("Pareto", "Merchandising & Inventory", "$75", "140k", "+12%", "8.5%", "15% of safety stock", "85% Probability")


def sales(drop: float = 0.5, seed: int = 3) -> pd.DataFrame:
    """Six months of daily sales over 10 products where two products bring most of the money, and June is `drop` of May."""
    rng = np.random.default_rng(seed)
    days = pd.date_range("2024-01-01", "2024-06-30", freq="D")
    weights = np.array([40, 30, 8, 6, 5, 4, 3, 2, 1, 1], dtype=float)
    rows = []
    for n, day in enumerate(days):
        for k in range(3):
            product = int(rng.choice(10, p=weights / weights.sum()))
            amount = round(float(rng.uniform(80, 120)) * (drop if day.month == 6 else 1.0), 2)
            rows.append({"order_id": f"O{n:03d}-{k}", "date": day.strftime("%Y-%m-%d"), "product": f"P{product}", "amount": amount, "qty": int(rng.integers(1, 4))})
    return pd.DataFrame(rows)


@pytest.fixture(scope="module")
def run():
    df = sales()
    result = PowerPilotIntelligencePipeline().execute(df, "shop.csv", domain_override="retail")
    return df, result.result, result.cleaned_dataframe


def test_a_kpi_that_fell_becomes_a_decision_quoting_the_computed_change(run) -> None:
    df, result, _ = run
    monthly = df.assign(m=pd.to_datetime(df["date"]).dt.to_period("M")).groupby("m")["amount"].sum()
    expected = (monthly["2024-06"] - monthly["2024-05"]) / monthly["2024-05"] * 100
    decision = next(d for d in result.decision_report.primary_decisions if d.action_title.startswith("Total Sales Revenue fell"))
    assert f"{abs(expected):.1f}%" in decision.action_title
    assert f"{expected:+.1f}%" in decision.description
    assert decision.urgency == "IMMEDIATE" and decision.risk_level == "HIGH"  # a fall of 25% or more
    assert "Rule:" in decision.reasoning and decision.supporting_evidence


def test_concentration_is_computed_and_the_what_ifs_are_arithmetic_on_it(run) -> None:
    df, result, _ = run
    by_product = df.groupby("product")["amount"].sum().sort_values(ascending=False)
    share = by_product.iloc[:2].sum() / by_product.sum()  # the top 20% of 10 products is 2
    decision = next(d for d in result.decision_report.primary_decisions if d.action_title.startswith("Protect your top"))
    assert f"{share * 100:.0f}%" in decision.action_title and "2 of 10" in decision.action_title
    first, second = result.decision_report.scenario_options
    assert f"{0.1 * share * 100:.1f}%" in first.projected_impact
    assert f"{by_product.iloc[0] / by_product.sum() * 100:.1f}%" in second.projected_impact
    assert all("not a forecast" in s.assumptions[0] for s in result.decision_report.scenario_options)


def test_nothing_in_a_decision_is_invented(run) -> None:
    _, result, _ = run
    report = result.decision_report
    assert report.primary_decisions
    for d in report.primary_decisions:
        assert d.expected_roi == "" and d.confidence is None
        text = " ".join([d.action_title, d.description, d.reasoning, *d.supporting_evidence])
        assert not any(bad in text for bad in INVENTED), text
    for s in report.scenario_options:
        assert s.probability_of_success is None


def test_a_steady_business_gets_no_revenue_movement_decision() -> None:
    df = sales(drop=1.0)
    result = PowerPilotIntelligencePipeline().execute(df, "shop.csv", domain_override="retail").result
    assert not [d for d in result.decision_report.primary_decisions if d.action_title.startswith("Total Sales Revenue ")]


def test_a_table_with_no_dates_and_no_dimension_has_nothing_to_decide() -> None:
    df = pd.DataFrame({"a": np.arange(1, 41), "b": np.arange(41, 81)})
    result = PowerPilotIntelligencePipeline().execute(df, "plain.csv").result
    report = result.decision_report
    assert not [d for d in report.primary_decisions if "fell" in d.action_title or "Protect" in d.action_title]
    if not report.primary_decisions:
        assert "does not invent" in report.executive_decision_summary


def test_the_movement_and_concentration_helpers_return_nothing_without_the_data(run) -> None:
    df, result, cleaned = run
    assert kpi_movements(result.kpi_report, None, "date") == [] and kpi_movements(result.kpi_report, cleaned, None) == []
    assert concentration(result.kpi_report, None, result.dataset_profile) is None
    assert concentration(None, cleaned, result.dataset_profile) is None


def test_a_negative_total_is_never_turned_into_a_share() -> None:
    df = sales()
    df.loc[0, "amount"] = -50.0
    result = PowerPilotIntelligencePipeline().execute(df, "shop.csv", domain_override="retail").result
    found = concentration(result.kpi_report, df, result.dataset_profile)
    assert found is None or found.column != "amount"  # revenue now has a negative, so it is skipped; units may still be shared out


def test_the_thresholds_are_settings_not_constants(run, monkeypatch) -> None:
    from app.core import config

    _, result, _ = run
    monkeypatch.setattr(config.get_settings(), "decision_min_change_pct", 90.0)
    monkeypatch.setattr(config.get_settings(), "decision_min_concentration", 0.99)
    from app.intelligence.decision_engine import DecisionEngine

    again = DecisionEngine().decide(result.dataset_profile, kpi_report=result.kpi_report, insight_report=None, df=run[2])
    assert not [d for d in again.primary_decisions if " fell " in d.action_title or d.action_title.startswith("Protect")]
    assert again.scenario_options == ()


def test_every_plugin_gives_the_same_numbers_and_differs_only_in_who_should_look(run) -> None:
    _, result, cleaned = run
    by_owner = {}
    for cls in DECISION_ENGINE_REGISTRY:
        report = cls().decide(result.dataset_profile, kpi_report=result.kpi_report, insight_report=None, df=cleaned)
        by_owner[cls.owner] = [(d.action_title, d.description) for d in report.primary_decisions]
    assert len({repr(v) for v in by_owner.values()}) == 1 and len(by_owner) == len(DECISION_ENGINE_REGISTRY)


def test_a_correlation_is_not_a_decision(run) -> None:
    """"Look into: Strong Positive Driver: Sales & Profit" says what moves together, not what to do."""
    _, result, _ = run
    titles = [d.action_title for d in result.decision_report.primary_decisions]
    assert not any("Positive Driver" in t or "Negative Driver" in t for t in titles), titles


def test_a_correlation_stays_an_insight_but_never_becomes_an_action() -> None:
    rng = np.random.default_rng(9)
    n = 200
    x = rng.normal(50, 10, n)
    df = pd.DataFrame({"visit": [f"V{i}" for i in range(n)], "date": pd.date_range("2024-01-01", periods=n).strftime("%Y-%m-%d"), "bill": x * 20 + rng.normal(0, 5, n), "qty": x})
    result = PowerPilotIntelligencePipeline().execute(df, "c.csv", domain_override="retail").result
    assert any(i.category == "CORRELATION" for i in result.insight_report.insights)
    assert not any("Driver" in d.action_title for d in result.decision_report.primary_decisions)
