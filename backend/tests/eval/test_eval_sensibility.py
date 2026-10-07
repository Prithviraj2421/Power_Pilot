"""The benchmark's new parts: aggregation labels, the no_sensibility_gate ablation, the nonsense-measure rate, card faithfulness."""

from __future__ import annotations

import json

import pytest

from eval import aggregation, common
from eval.metrics import faithfulness, sensibility
from eval.systems import VARIANTS, ablation, run_pipeline

from tests.kpi.nonsense_data import TRUTH, nonsense_frame


def require_data() -> None:
    if not (common.RAW / "golden_superstore.csv").exists():
        pytest.skip("benchmark datasets not downloaded (python -m eval.datasets.download)")


# --- labels ------------------------------------------------------------------------------------------------------------


def test_every_numeric_column_of_every_dataset_is_labelled_and_the_json_is_in_sync() -> None:
    require_data()
    built = aggregation.build()  # raises if a numeric column has no label
    assert built == json.loads(aggregation.PATH.read_text(encoding="utf-8")), "run `python -m eval.aggregation`"
    assert set(built) == set(common.dataset_ids())
    kinds = {kind for columns in built.values() for kind in columns.values()}
    assert kinds <= set(aggregation.CLASSES) and {"additive", "non_additive", "identifier"} <= kinds


def test_binary_columns_are_never_scored() -> None:
    import pandas as pd

    frame = pd.DataFrame({"flag": [0, 1, 1, 0]})
    assert aggregation.classify("anything", "flag", frame) == "ambiguous"


# --- the ablation ------------------------------------------------------------------------------------------------------


def test_the_no_sensibility_gate_variant_is_registered_and_restores_itself() -> None:
    assert "no_sensibility_gate" in VARIANTS
    df = nonsense_frame()
    with ablation("no_sensibility_gate"):
        ablated = run_pipeline(df, "shop.csv", "no_sensibility_gate", domain_override="unknown")
    normal = run_pipeline(df, "shop.csv", "full", domain_override="unknown")
    assert any("SUM('shop'[unit_price])" == k.formula for k in ablated.result.kpi_report.all_kpis)
    assert not any("SUM('shop'[unit_price])" == k.formula for k in normal.result.kpi_report.all_kpis)


# --- the nonsense-measure rate ----------------------------------------------------------------------------------------


def test_the_rate_is_judged_from_the_dax_text_and_the_hand_labels() -> None:
    assert sensibility.summed_columns("DIVIDE(SUM('t'[a b]), DISTINCTCOUNT('t'[c]))") == ["a b"]
    assert sensibility.summed_columns("AVERAGE('t'[p])") == []

    class K:
        def __init__(self, name, formula):
            self.name, self.formula = name, formula

    run = type("R", (), {"result": type("X", (), {"kpi_report": type("Y", (), {"all_kpis": [
        K("sum price", "SUM('t'[price])"), K("avg price", "AVERAGE('t'[price])"), K("stock", "SUM('t'[stock])"),
        K("last stock", "CALCULATE(SUM('t'[stock]), LASTNONBLANK('t'[d], CALCULATE(SUM('t'[stock]))))"), K("sales", "SUM('t'[sales])"),
    ]})()})()})()
    rows = sensibility.nonsense_rows("t", {"price": "non_additive", "stock": "semi_additive", "sales": "additive"}, run, "x")
    assert [r["nonsense"] for r in rows] == [True, False, True, False, False]
    assert sensibility.score(rows) == {"emitted": 5, "nonsense": 2, "nonsense_rate": 0.4}


def test_with_the_gate_the_adversarial_nonsense_rate_is_zero_in_every_domain() -> None:
    df = nonsense_frame()
    for options in ({}, {"domain_override": "unknown"}, {"domain_override": "finance"}):
        run = run_pipeline(df, "shop.csv", "full", **options)
        score = sensibility.score(sensibility.nonsense_rows("shop", TRUTH, run, "full"))
        assert score["emitted"] > 0 and score["nonsense"] == 0, options


def test_without_the_gate_the_generic_plugin_sums_prices_ratings_and_the_stock() -> None:
    """Where the old behaviour showed: with no domain, every numeric column got a total."""
    df = nonsense_frame()
    with ablation("no_sensibility_gate"):
        run = run_pipeline(df, "shop.csv", "no_sensibility_gate", domain_override="unknown")
    rows = sensibility.nonsense_rows("shop", TRUTH, run, "no_sensibility_gate")
    bad = {c for r in rows for c in r["columns"].split(";") if c}
    assert {"unit_price", "discount_pct", "rating", "stock_on_hand"} <= bad
    assert sensibility.score(rows)["nonsense_rate"] > 0.5


# --- explanation faithfulness ----------------------------------------------------------------------------------------


def test_every_card_of_the_adversarial_run_is_faithful_in_every_language() -> None:
    run = run_pipeline(nonsense_frame(), "shop.csv", "full", domain_override="unknown")
    rows = faithfulness.card_rows("shop", run.result, run.cleaned)
    assert {r["lang"] for r in rows} == {"en", "hi", "mr"} and len(rows) >= 18
    assert all(r["faithful"] for r in rows), [r for r in rows if not r["faithful"]][:3]
    assert sum(r["numbers_checked"] for r in rows) > 50  # it really read numbers out of the text


def test_the_faithfulness_metric_flags_a_number_the_trace_cannot_explain() -> None:
    run = run_pipeline(nonsense_frame(), "shop.csv", "full")
    kpi = run.result.kpi_report.all_kpis[0]
    from app.intelligence.explain.card import build_card
    from app.intelligence.explain.format import detect_currency

    card = build_card(kpi_id="x", dataset_id="x", kpi=kpi, df=run.cleaned, currency=detect_currency([], run.cleaned), date_column="date", dimension="store")
    assert faithfulness.check_card(card, kpi, run.cleaned)[1] == []
    card["rows"]["summary"] = "7,654,321 of your rows went into this number."
    checked, stray = faithfulness.check_card(card, kpi, run.cleaned)
    assert checked > 0 and stray and "7,654,321" in stray[0]


@pytest.mark.parametrize("variant", ["no_kpi_verifier", "no_sensibility_gate", "full"])
def test_every_pipeline_variant_runs_end_to_end(variant) -> None:
    """Found by the benchmark: adding the sensibility arguments to `verify` broke the `no_kpi_verifier` stand-in for every dataset."""
    run = run_pipeline(nonsense_frame(), "shop.csv", variant)
    assert run.error is None and run.result.kpi_report.all_kpis


def test_stripping_names_never_cuts_a_real_number_in_two() -> None:
    """Found by the benchmark: a category value like "7" was removed from "7,556", leaving "556" to be read as a claim."""
    strip = faithfulness._strip_names
    assert strip("Does 7,556 sound right for 7?", ["7", "428"]) == "Does 7,556 sound right for 7?"
    stripped = strip("Does 321,571 sound right for Item 12?", ["Item 12"])
    assert "321,571" in stripped and "Item 12" not in stripped
    assert "Caucasian" not in strip("biggest race: Caucasian here", ["Caucasian"])
    assert "Item 01" not in strip("the biggest product is Item 01.", ["Item 01"])


def test_the_classifier_is_scored_on_both_sides_so_refusing_everything_cannot_look_good() -> None:
    run = run_pipeline(nonsense_frame(), "shop.csv", "full")
    rows = sensibility.classifier_rows("shop", TRUTH, run.result)
    by_column = {r["column"]: r for r in rows}
    assert set(by_column) == set(TRUTH)  # every labelled numeric column was classified
    score = sensibility.classifier_score(rows)
    assert score["recall"] == 1.0 and score["false_refusal_rate"] == 0.0
    assert by_column["unit_price"]["refused"] and not by_column["amount"]["refused"] and not by_column["stock_on_hand"]["refused"]

    everything_refused = [{**r, "refused": True} for r in rows]  # a classifier that refuses every sum
    bad = sensibility.classifier_score(everything_refused)
    assert bad["recall"] == 1.0 and bad["false_refusal_rate"] == 1.0
