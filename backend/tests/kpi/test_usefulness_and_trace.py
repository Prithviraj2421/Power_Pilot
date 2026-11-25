"""Usefulness scoring, and the decision trace that is recorded while the engine works."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from app.common.enums import DatasetDomain, PhysicalType, SemanticType
from app.intelligence.kpi.column_resolver import ColumnResolver
from app.intelligence.kpi.ir import Measure, Op, Ratio, average, distinct, total
from app.intelligence.kpi.plugins import KPI_RECOMMENDATION_REGISTRY, FallbackKPIPlugin
from app.intelligence.kpi.reasons import LANGUAGES, known_codes, reason, render
from app.intelligence.kpi.trace import account_rows, rows_used_mask
from app.intelligence.kpi.usefulness import assess, complexity, main_dimension
from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline

from tests.kpi.nonsense_data import nonsense_frame, profiled


# --- usefulness --------------------------------------------------------------------------------------------------------


@pytest.fixture
def table() -> pd.DataFrame:
    rng = np.random.default_rng(11)
    n = 240
    region = rng.choice(["North", "South", "East", "West", "Centre"], n)
    base = {"North": 100, "South": 200, "East": 300, "West": 400, "Centre": 500}
    sales = np.array([base[r] for r in region]) * rng.uniform(0.9, 1.1, n)
    return pd.DataFrame(
        {
            "region": region,
            "date": pd.date_range("2024-01-01", periods=n, freq="D"),
            "sales": sales.round(2),
            "flat": np.full(n, 7.0),
            "twice_sales": (sales * 2).round(2),
            "mostly_blank": [np.nan] * 230 + list(range(10)),
            "noise": rng.normal(50, 0.01, n),
        }
    )


def scored(table, *kpis):
    profile, _ = profiled(table, "t.csv")
    return assess(list(kpis), table, profile, "date")


def test_a_kpi_that_varies_across_the_main_dimension_scores_well(table) -> None:
    out = scored(table, ("Total Sales", total("sales")))["Total Sales"]
    assert out.useful and out.score > 0.7
    assert out.reasons[0].code == "use.varies" and out.reasons[0].params["dimension"] == "region"


def test_a_constant_kpi_is_not_useful(table) -> None:
    out = scored(table, ("Flat", average("flat")))["Flat"]
    assert not out.useful and out.score == 0.0 and out.reasons[0].code == "use.constant"


def test_a_kpi_on_a_mostly_blank_column_is_not_useful(table) -> None:
    out = scored(table, ("Sparse", total("mostly_blank")))["Sparse"]
    assert not out.useful
    assert any(r.code == "use.sparse" for r in out.reasons)


def test_a_barely_varying_kpi_scores_lower_but_stays_useful(table) -> None:
    noisy = scored(table, ("Noise", average("noise")), ("Sales", total("sales")))
    assert noisy["Noise"].useful and noisy["Noise"].score < noisy["Sales"].score
    assert any(r.code == "use.low_variation" for r in noisy["Noise"].reasons)


def test_of_two_near_duplicates_the_simpler_is_kept(table) -> None:
    from app.intelligence.kpi.ir import Compare, Filter

    everywhere = Measure(Op.SUM, "twice_sales", Filter("region", Compare.NE, "Nowhere"))  # same values, one more part
    out = scored(table, ("Twice", everywhere), ("Sales", total("sales")))
    dup = out["Twice"]
    assert not dup.useful and any(r.code == "use.duplicate_of" and r.params["other"] == "Sales" for r in dup.reasons)
    assert out["Sales"].useful


def test_unrelated_kpis_are_not_flagged_as_duplicates(table) -> None:
    out = scored(table, ("Sales", total("sales")), ("Blank", total("mostly_blank")))
    assert not any(r.code == "use.duplicate_of" for r in out["Sales"].reasons)


def test_too_few_groups_is_neutral_not_a_verdict() -> None:
    table = pd.DataFrame({"x": [1.0, 2.0, 3.0, 4.0], "label": ["a", "a", "a", "a"]})
    profile, _ = profiled(table, "t.csv")
    out = assess([("Sum", total("x"))], table, profile, None)["Sum"]
    assert out.reasons[0].code == "use.few_groups" and out.useful


def test_complexity_orders_simple_before_compound() -> None:
    assert complexity(total("a")) < complexity(Ratio(total("a"), total("b")))


def test_the_main_dimension_is_a_descriptive_column_with_a_manageable_number_of_values(table) -> None:
    profile, _ = profiled(table, "t.csv")
    assert main_dimension(profile, table) == "region"


def test_the_engine_ranks_by_usefulness_and_puts_useless_kpis_last() -> None:
    rng = np.random.default_rng(2)
    n = 200
    df = pd.DataFrame(
        {
            "city": rng.choice(["a", "b", "c", "d"], n),
            "date": pd.date_range("2024-01-01", periods=n),
            "rating": np.full(n, 3.0),
            "beta": rng.uniform(1, 100, n).round(2),
            "gamma": rng.uniform(1, 100, n).round(2),
        }
    )
    result = PowerPilotIntelligencePipeline().execute(df, "t.csv", domain_override="unknown").result
    kpis = result.kpi_report.all_kpis
    useless = [k for k in kpis if not k.useful]
    assert useless and list(kpis[-len(useless):]) == useless  # the constant one is last
    assert all(k.usefulness_score is not None and k.usefulness_reasons for k in kpis)
    assert [k.name for k in result.kpi_report.primary_kpis] == [k.name for k in kpis[:3]]


# --- the trace ---------------------------------------------------------------------------------------------------------


def test_the_resolver_records_what_it_weighed_and_why_each_column_lost() -> None:
    df = nonsense_frame()
    profile, entities = profiled(df)
    from app.intelligence.kpi.additivity import classify_columns

    classify_columns(profile, df, entities)
    r = ColumnResolver(profile, entities)
    picked = r.measure(SemanticType.REVENUE, ("sales", "revenue", "amount"))
    assert picked == "amount"
    decision = r.decisions[-1]
    assert decision.role == "revenue" and decision.chosen == "amount"
    assert decision.considered[0].column == "amount" and decision.considered[0].rejected is None
    losers = {c.column: c.rejected.code for c in decision.considered[1:]}
    assert losers["unit_price"] == "skip.not_summable" and losers["invoice_no"] == "skip.not_summable"
    assert all(code for code in losers.values())
    assert r.roles_for("amount") == (decision,) and r.roles_for("qty") == ()


@pytest.mark.parametrize("keywords", [("sales", "amount"), ("amount", "sales"), ("nothing",)])
def test_recording_never_changes_which_column_is_picked(keywords) -> None:
    df = nonsense_frame()
    profile, entities = profiled(df)
    r = ColumnResolver(profile, entities)
    assert r.measure(None, keywords) == r._pick(
        [c for c in profile.columns if c.physical_type in (PhysicalType.INTEGER, PhysicalType.FLOAT, PhysicalType.DECIMAL) and not c.identifier],
        None,
        keywords,
    )


def test_every_plugin_candidate_has_a_question_and_the_roles_behind_it(make_dataset) -> None:
    columns = [
        ("revenue", PhysicalType.FLOAT), ("expenses", PhysicalType.FLOAT), ("order_id", PhysicalType.TEXT), ("quantity", PhysicalType.INTEGER),
        ("customer_id", PhysicalType.TEXT), ("employee_id", PhysicalType.TEXT), ("salary", PhysicalType.FLOAT), ("tenure", PhysicalType.FLOAT),
        ("patient_id", PhysicalType.TEXT), ("length_of_stay", PhysicalType.FLOAT), ("treatment_cost", PhysicalType.FLOAT), ("freight", PhysicalType.FLOAT),
        ("delay", PhysicalType.FLOAT), ("units", PhysicalType.INTEGER), ("spend", PhysicalType.FLOAT), ("conversions", PhysicalType.INTEGER),
        ("clicks", PhysicalType.INTEGER), ("impressions", PhysicalType.INTEGER),
    ]
    seen = 0
    for plugin_cls in (*KPI_RECOMMENDATION_REGISTRY, FallbackKPIPlugin):
        plugin = plugin_cls()
        profile, df = make_dataset("t.csv", plugin.target_domain, *columns)
        for candidate in plugin.recommend(profile, None, None, None, [], df):
            seen += 1
            assert candidate.question.strip().endswith(("?", ".")), (plugin_cls.__name__, candidate.name)
            if candidate.expression != Measure(Op.COUNT):
                assert candidate.roles, (plugin_cls.__name__, candidate.name, "no column decision recorded")
    assert seen >= 20


def test_rows_are_accounted_for_with_example_labels() -> None:
    df = pd.DataFrame({"amt": [10.0, None, 5.0, "oops", 7.0, None], "kind": ["a", "a", "b", "a", "b", "a"]}, index=[100, 101, 102, 103, 104, 105])
    from app.intelligence.kpi.ir import Compare, Filter

    expr = Measure(Op.SUM, "amt", Filter("kind", Compare.EQ, "a"))
    account = account_rows(expr, df)
    assert account.total == 6 and account.used == 1
    by_code = {s.reason.code: s for s in account.skipped}
    assert by_code["rows.filtered_out"].count == 2 and by_code["rows.filtered_out"].examples == (102, 104)
    assert by_code["rows.blank"].count == 2 and by_code["rows.blank"].examples == (101, 105)
    assert by_code["rows.not_number"].count == 1 and by_code["rows.not_number"].examples == (103,)
    assert int(rows_used_mask(expr, df).sum()) == account.used


def test_at_most_five_example_rows_per_reason() -> None:
    df = pd.DataFrame({"amt": [None] * 40 + [1.0] * 10})
    assert len(account_rows(total("amt"), df).skipped[0].examples) == 5


def test_a_last_value_counts_other_dates_as_left_out() -> None:
    df = pd.DataFrame({"d": pd.to_datetime(["2024-01-01", "2024-01-02", "2024-01-02"]), "stock": [5.0, 6.0, 7.0]})
    from app.intelligence.kpi.ir import latest_total

    account = account_rows(latest_total("stock", "d"), df)
    assert account.used == 2 and account.skipped[0].reason.code == "rows.not_latest"


def test_every_kpi_shown_or_rejected_carries_a_trace_and_the_value_in_it_is_the_value_shown() -> None:
    df = nonsense_frame()
    result = PowerPilotIntelligencePipeline().execute(df, "shop.csv", domain_override="retail").result
    report = result.kpi_report
    for k in (*report.all_kpis, *report.rejected_kpis):
        assert k.trace is not None, k.name
        assert k.trace.question and k.trace.gates and k.trace.rows is not None
        if k.verified:
            assert k.trace.computed_value == k.computed_value
    shown = report.all_kpis[0].trace
    assert [g.name for g in shown.gates][:2] == ["correct", "sensible"]
    assert shown.rows.total == len(df) and shown.basis == "analysed"


# --- the reasons catalogue ---------------------------------------------------------------------------------------------


def test_every_reason_exists_in_all_three_languages_with_the_same_placeholders() -> None:
    import re

    from app.intelligence.kpi import reasons

    for code, templates in reasons._T.items():
        assert set(templates) == set(LANGUAGES), code
        holes = {lang: set(re.findall(r"\{(\w+)", text)) for lang, text in templates.items()}
        assert holes["hi"] == holes["en"] == holes["mr"], (code, holes)


def test_a_reason_renders_from_code_and_params_in_every_language() -> None:
    r = reason("rows.blank", column="Price")
    assert r.render("en") == "'Price' is empty on these rows" == r.text
    assert "Price" in r.render("hi") and "Price" in r.render("mr") and r.render("hi") != r.render("en")
    assert render("use.varies", {"dimension": "region", "cv": 0.25}, "en") == "it differs across 'region' (spread 25% of its average)"
    with pytest.raises(KeyError):
        reason("not.a.code")
    assert "rows.blank" in known_codes()
