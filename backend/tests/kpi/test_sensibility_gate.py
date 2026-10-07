"""The second gate: calculated correctly is not the same as worth calculating."""

from __future__ import annotations

from unittest import mock

import numpy as np
import pandas as pd
import pytest

from app.common.enums import DatasetDomain, Priority
from app.intelligence.kpi.additivity import classify_columns
from app.intelligence.kpi.candidate import KPICandidate
from app.intelligence.kpi.column_resolver import table_for
from app.intelligence.kpi.ir import Compare, Difference, Filter, Measure, Op, Ratio, average, distinct, latest_total, total
from app.intelligence.kpi.verification import verify
from app.intelligence.kpi_engine import KPIEngine

from tests.kpi.nonsense_data import nonsense_frame, profiled


@pytest.fixture(scope="module")
def shop():
    df = nonsense_frame()
    profile, entities = profiled(df)
    return df, profile, entities, classify_columns(profile, df, entities)


def gate(expr, shop, **kw):
    df, profile, _, additivity = shop
    return verify(expr, df, "shop", additivity=additivity, date_column="date", **kw)


# --- the gate itself ---------------------------------------------------------------------------------------------------


def test_without_additivity_the_gate_is_skipped_so_reverse_engineering_can_still_reproduce_a_summed_price(shop) -> None:
    result = verify(total("unit_price"), shop[0], "shop")
    assert result.verified and result.sensible and not result.problems and result.proposal is None


def test_summing_a_per_item_price_is_refused_and_the_average_is_proposed(shop) -> None:
    result = gate(total("unit_price"), shop)
    assert result.verified and not result.sensible  # calculated correctly, but not worth calculating
    assert result.problems[0].code == "sensible.sum_non_additive"
    assert "unit_price" in result.problems[0].text and "average" in result.problems[0].text.lower()
    assert result.proposal == average("unit_price")


@pytest.mark.parametrize("column", ["discount_pct", "rating"])
def test_other_per_item_columns_get_the_average(shop, column) -> None:
    result = gate(total(column), shop)
    assert not result.sensible and result.proposal == average(column)


@pytest.mark.parametrize("column", ["phone", "pincode", "invoice_no"])
def test_summing_an_identifier_is_refused_and_counting_different_values_is_proposed(shop, column) -> None:
    result = gate(total(column), shop)
    assert not result.sensible
    assert result.problems[0].code == "sensible.sum_identifier"
    assert result.proposal == distinct(column)


def test_summing_a_stock_over_time_is_rewritten_to_its_last_value(shop) -> None:
    result = gate(total("stock_on_hand"), shop)
    assert not result.sensible and result.problems[0].code == "sensible.last_value"
    assert result.proposal == latest_total("stock_on_hand", "date")
    assert gate(latest_total("stock_on_hand", "date"), shop).sensible  # the rewrite itself is fine


def test_sums_of_real_quantities_pass(shop) -> None:
    for column in ("amount", "qty"):
        result = gate(total(column), shop)
        assert result.sensible and not result.warnings


def test_a_non_additive_column_inside_a_ratio_is_refused_but_no_alternative_is_invented(shop) -> None:
    result = gate(Ratio(total("amount"), total("unit_price")), shop)
    assert not result.sensible and result.proposal is None


def test_a_stock_inside_a_ratio_is_rewritten_in_place(shop) -> None:
    result = gate(Ratio(total("amount"), total("stock_on_hand")), shop)
    assert result.proposal == Ratio(total("amount"), latest_total("stock_on_hand", "date"))


def test_an_unsure_class_only_warns_it_never_refuses() -> None:
    rng = np.random.default_rng(5)
    df = pd.DataFrame({"zed": rng.normal(100, 10, 60).round(1), "other": rng.integers(0, 4, 60)})
    profile, entities = profiled(df)
    additivity = classify_columns(profile, df, entities)
    from dataclasses import replace

    from app.intelligence.kpi.additivity import Additivity

    shaky = {**additivity, "zed": replace(additivity["zed"], klass=Additivity.NON_ADDITIVE, confidence=0.4)}
    result = verify(total("zed"), df, "t", additivity=shaky)
    assert result.sensible and result.warnings[0].code == "sensible.unsure_class"


# --- shares and flags --------------------------------------------------------------------------------------------------


@pytest.fixture
def returns() -> pd.DataFrame:
    return pd.DataFrame({"kind": ["a", "b", "a", "b", "a", "b"] * 5, "amount": [10.0, 5.0, -50.0, 5.0, 10.0, 5.0] * 5})


def test_a_true_share_must_stay_between_0_and_100_percent(returns) -> None:
    additivity = {"amount": classify_columns(*profiled(returns, "r.csv")[:1], returns, [])["amount"]}
    part = Measure(Op.SUM, "amount", Filter("kind", Compare.EQ, "a"))
    share = Ratio(part, total("amount"), scale=100)  # part of the same whole
    # amount sums to 25*... the part is a negative share of the whole once refunds dominate
    value = verify(share, returns, "r", additivity=additivity).value
    result = verify(share, returns, "r", additivity=additivity)
    assert not 0 <= value <= 100
    assert not result.sensible and result.problems[0].code == "sensible.share_range"


def test_a_ratio_of_different_things_may_exceed_100_percent_and_is_not_refused(shop) -> None:
    # expenses / revenue can be above 100% for a loss-making shop: real, so not a "share"
    result = gate(Ratio(total("qty"), total("amount"), scale=100), shop)
    assert result.sensible


def test_a_negative_revenue_total_is_flagged_not_hidden() -> None:
    df = pd.DataFrame({"sales": [-10.0, -20.0, 5.0] * 10, "city": ["a", "b", "c"] * 10})
    profile, entities = profiled(df)
    result = verify(total("sales"), df, "t", additivity=classify_columns(profile, df, entities))
    assert result.sensible
    assert [w.code for w in result.warnings] == ["sensible.negative_total"]


def test_a_total_that_equals_the_row_count_is_flagged() -> None:
    df = pd.DataFrame({"qty": [1] * 40, "item": [f"i{n}" for n in range(40)]})
    profile, entities = profiled(df)
    result = verify(total("qty"), df, "t", additivity=classify_columns(profile, df, entities))
    assert "sensible.equals_row_count" in [w.code for w in result.warnings]


# --- the engine --------------------------------------------------------------------------------------------------------


class _BadPlugin:
    """A domain plugin that proposes exactly the nonsense the gate exists to stop."""

    target_domain = DatasetDomain.RETAIL

    def recommend(self, *args, **kwargs):
        def candidate(name, expr, question):
            return KPICandidate(name, Priority.HIGH, 0.9, "proposed", expr, question=question)

        return (
            candidate("Total Unit Price", total("unit_price"), "What is the total price?"),
            candidate("Total Stock", total("stock_on_hand"), "How much stock is there?"),
            candidate("Total Sales", total("amount"), "How much came in?"),
        )


def run_engine(shop):
    df, profile, entities, _ = shop
    profile.detected_domain = DatasetDomain.RETAIL
    engine = KPIEngine()
    engine._plugins[DatasetDomain.RETAIL] = _BadPlugin()
    return engine.recommend(profile, entities=entities, df=df)


def test_the_engine_replaces_nonsense_with_the_sensible_alternative_and_keeps_the_audit_trail(shop) -> None:
    report = run_engine(shop)
    shown = {k.name: k for k in report.all_kpis}
    assert set(shown) == {"Total Sales", "Average Unit Price", "Total Stock (latest)"}
    assert shown["Average Unit Price"].formula == "AVERAGE('shop'[unit_price])"
    assert "LASTNONBLANK" in shown["Total Stock (latest)"].formula
    rejected = {k.name: k for k in report.rejected_kpis}
    assert set(rejected) == {"Total Unit Price", "Total Stock"}
    for k in rejected.values():
        assert k.verified and not k.sensible  # calculated correctly, refused for making no sense
        assert k.verification_note


def test_the_replacement_records_why_in_its_trace_and_passed_both_gates(shop) -> None:
    report = run_engine(shop)
    avg = next(k for k in report.all_kpis if k.name == "Average Unit Price")
    assert [g.name for g in avg.trace.gates if g.name != "useful"] == ["correct", "sensible"]
    assert all(g.passed for g in avg.trace.gates if g.name != "useful")
    assert avg.trace.notes[0].code == "proposal.replaced"
    assert avg.trace.key == "total-unit-price"  # a fix is stored under the plugin's own key
    assert avg.question.startswith("What is the total price") or "average" in avg.question


def test_with_the_gate_removed_the_nonsense_is_emitted_which_is_what_the_ablation_measures(shop) -> None:
    df, profile, entities, additivity = shop
    from app.intelligence.kpi.additivity import Additivity, AdditivityInfo

    everything_additive = {c: AdditivityInfo(c, Additivity.ADDITIVE, "ablation", 1.0) for c in additivity}

    def fake_classify(profile, df, entities=None):
        for column in profile.columns:
            if column.name in everything_additive:
                column.additivity = everything_additive[column.name]
        return everything_additive

    with mock.patch("app.intelligence.kpi_engine.classify_columns", fake_classify):
        report = run_engine(shop)
    assert "SUM('shop'[unit_price])" in {k.formula for k in report.all_kpis}


def test_a_forced_choice_is_kept_with_a_warning_and_says_so(shop) -> None:
    df, profile, entities, _ = shop
    profile.detected_domain = DatasetDomain.RETAIL
    engine = KPIEngine()
    engine._plugins[DatasetDomain.RETAIL] = _BadPlugin()
    fixes = {"total-sales": {"revenue": {"column": "unit_price", "force": True, "why": "you said so"}}}

    class WithRole(_BadPlugin):
        def recommend(self, *args, **kwargs):
            from app.intelligence.kpi.column_resolver import ColumnResolver

            r = ColumnResolver(profile, entities)
            r.record_listed("revenue", "amount")
            return (KPICandidate("Total Sales", Priority.HIGH, 0.9, "p", total("amount"), question="q", roles=r.roles_for("amount")),)

    engine._plugins[DatasetDomain.RETAIL] = WithRole()
    report = engine.recommend(profile, entities=entities, df=df, kpi_fixes=fixes)
    kpi = report.all_kpis[0]
    assert kpi.formula == "SUM('shop'[unit_price])" and kpi.sensible
    assert any("per-item" in w for w in kpi.warnings)
    assert [n.code for n in kpi.trace.notes] == ["fix.set_by_you", "fix.forced"]
    assert kpi.trace.roles[0].set_by == "you"
