"""The explanation card: built from the trace only, faithful to the numbers, in three languages."""

from __future__ import annotations

import json
import re
from types import SimpleNamespace

import numpy as np
import pandas as pd
import pytest

from app.common.enums import PhysicalType
from app.core.config import Settings
from app.intelligence.explain import strings
from app.intelligence.explain.card import build_card, rows_page, sample_rows, value_kind
from app.intelligence.explain.confidence import assess as confidence
from app.intelligence.explain.dax_lines import translate
from app.intelligence.explain.format import detect_currency, format_value, group, indian_words
from app.intelligence.explain.rephrase import CardRephraser
from app.intelligence.explain.spotcheck import best_month, biggest_category, build_spot_check
from app.intelligence.explain.words import describe as describe_i18n
from app.intelligence.kpi.compilers import DaxCompiler
from app.intelligence.kpi.ir import Compare, DatePart, Filter, Measure, Op, Ratio, latest_total, total
from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline
from app.reverse.describe import describe as describe_en

from eval.metrics.faithfulness import unexplained_numbers
from tests.kpi.nonsense_data import nonsense_frame


@pytest.fixture(scope="module")
def shop():
    df = nonsense_frame()
    execution = PowerPilotIntelligencePipeline().execute(df, "shop.csv", domain_override="retail")
    return execution.result, execution.cleaned_dataframe


def card_for(shop, name="Total Sales Revenue", lang="en", currency=None):
    result, frame = shop
    kpi = next(k for k in (*result.kpi_report.all_kpis, *result.kpi_report.rejected_kpis) if k.name == name)
    cols = [(c.name, c.physical_type) for c in result.dataset_profile.columns]
    card = build_card(
        kpi_id=f"d:{name}", dataset_id="d", kpi=kpi, df=frame, currency=currency or detect_currency(cols, frame),
        date_column="date", dimension="store", lang=lang,
    )
    return card, kpi, frame


# --- the card ----------------------------------------------------------------------------------------------------------


def test_the_card_has_every_section_and_the_value_is_the_computed_value(shop) -> None:
    card, kpi, frame = card_for(shop)
    assert card["value"] == kpi.computed_value
    assert card["question"] == "How much money came in from sales?"
    assert card["how"] == "Sum of amount"
    assert card["rows"]["used"] == len(frame) and card["rows"]["total"] == len(frame)
    assert 3 <= len(card["rows"]["sample"]) <= 5 and set(card["rows"]["sample"][0]) == {"row", "amount"}  # only the columns used
    assert card["rows"]["link"].endswith("/kpis/d:Total Sales Revenue/rows?offset=0&limit=50")
    assert card["why_columns"][0]["chosen"] == "amount"
    assert card["check"]["kind"] in ("best_month", "biggest_category")
    assert card["confidence"]["level"] in ("high", "medium", "low") and card["confidence"]["reasons"]
    assert card["technical"]["dax"] == kpi.formula and card["technical"]["lines"]
    assert card["rephrased"] is False


def test_the_sample_rows_are_the_owners_real_rows(shop) -> None:
    card, kpi, frame = card_for(shop)
    for row in card["rows"]["sample"]:
        assert frame.loc[row["row"], "amount"] == row["amount"]


def test_nothing_left_out_says_so_and_a_filtered_kpi_lists_what_it_skipped() -> None:
    df = pd.DataFrame({"amt": [10.0, None, 5.0, 7.0, 9.0, 4.0] * 3, "kind": ["a", "a", "b", "a", "b", "a"] * 3,
                       "date": pd.date_range("2024-01-01", periods=18)})
    from app.intelligence.kpi.reasons import reason
    from app.intelligence.kpi.trace import KPITrace, account_rows
    from app.models.kpi_recommendation import KPIRecommendation
    from app.common.enums import Priority

    expr = Measure(Op.SUM, "amt", Filter("kind", Compare.EQ, "a"))
    kpi = KPIRecommendation("Sales of a", Priority.HIGH, 0.9, "r", formula=DaxCompiler("t").compile(expr), computed_value=1.0, verified=True,
                            expression=expr, trace=KPITrace(question="q?", rows=account_rows(expr, df), computed_value=1.0))
    card = build_card(kpi_id="d:x", dataset_id="d", kpi=kpi, df=df, currency=detect_currency([], df), date_column=None, dimension=None)
    reasons = [item["reason"] for item in card["left_out"]]
    assert any("condition" in r for r in reasons) and any("empty" in r for r in reasons)
    assert all(item["count"] > 0 and len(item["example_rows"]) <= 5 for item in card["left_out"])


def test_every_number_on_every_card_traces_to_the_trace_or_the_computed_values(shop) -> None:
    result, _ = shop
    for lang in strings.SUPPORTED:
        for kpi in (*result.kpi_report.all_kpis, *result.kpi_report.rejected_kpis):
            card, _, frame = card_for(shop, kpi.name, lang)
            assert unexplained_numbers(card, kpi, frame) == [], (lang, kpi.name)


def test_the_faithfulness_check_does_catch_an_invented_number(shop) -> None:
    card, kpi, frame = card_for(shop)
    card["how"] = "Sum of amount, which came to 4,242,424"
    assert unexplained_numbers(card, kpi, frame)


@pytest.mark.parametrize("lang", ["hi", "mr"])
def test_hindi_and_marathi_cards_use_the_same_numbers_and_translated_words(shop, lang) -> None:
    en, *_ = card_for(shop)
    other, *_ = card_for(shop, lang=lang)
    assert other["value_text"] == en["value_text"] and other["rows"]["used"] == en["rows"]["used"]
    assert other["titles"]["how"] != en["titles"]["how"] and other["how"] != en["how"]
    assert "amount" in other["how"]  # column names are never translated
    assert other["check"]["value_text"] == en["check"]["value_text"]
    assert other["technical"]["dax"] == en["technical"]["dax"]


def test_an_unknown_language_is_refused(shop) -> None:
    with pytest.raises(ValueError):
        card_for(shop, lang="fr")


# --- money the way the owner reads it ----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "text"),
    [(1234567.5, "₹12,34,568"), (99999, "₹99,999"), (100000, "₹1,00,000"), (-2500000, "-₹25,00,000"), (12.5, "₹12.50"), (0, "₹0.00")],
)
def test_indian_money_uses_lakh_and_crore_grouping(value, text) -> None:
    assert format_value(value, "money", "INR") == text


def test_other_data_gets_plain_grouping_and_no_symbol() -> None:
    assert format_value(1234567.5, "money", None) == "1,234,568"
    assert format_value(5400, "count", "INR") == "5,400"
    assert format_value(12.345, "percent", None) == "12.3%"
    assert group(12345678, 0, True) == "1,23,45,678" and group(12345678, 0, False) == "12,345,678"


def test_lakh_and_crore_words() -> None:
    assert indian_words(1234567) == "12.35 lakh" and indian_words(25_000_000) == "2.50 crore" and indian_words(99_999) is None


def test_inr_is_detected_from_evidence_and_never_assumed() -> None:
    plain = pd.DataFrame({"amount": [1.0, 2.0], "city": ["Paris", "Rome"]})
    cols = [("amount", PhysicalType.FLOAT), ("city", PhysicalType.CATEGORICAL)]
    assert detect_currency(cols, plain).code is None

    named = pd.DataFrame({"amount_inr": [1.0, 2.0]})
    assert detect_currency([("amount_inr", PhysicalType.FLOAT)], named).code == "INR"

    cities = pd.DataFrame({"city": ["Mumbai", "Pune", "Nagpur", "Mumbai"], "amount": [1, 2, 3, 4]})
    guess = detect_currency([("city", PhysicalType.CATEGORICAL), ("amount", PhysicalType.INTEGER)], cities)
    assert guess.code == "INR" and "Indian places" in guess.evidence[0]

    one_city = pd.DataFrame({"city": ["Mumbai", "Mumbai"], "amount": [1, 2]})
    assert detect_currency([("city", PhysicalType.CATEGORICAL)], one_city).code is None  # one place is not enough

    pins = pd.DataFrame({"pincode": [400001, 411001, 440001], "state": ["Maharashtra"] * 3})
    assert detect_currency([("pincode", PhysicalType.INTEGER), ("state", PhysicalType.CATEGORICAL)], pins).code == "INR"


def test_an_inr_card_writes_rupees_and_lakh(shop) -> None:
    from app.intelligence.explain.format import CurrencyGuess

    card, *_ = card_for(shop, currency=CurrencyGuess("INR", ("test",)))
    assert card["value_text"].startswith("₹") and re.fullmatch(r"₹\d{1,2}(,\d{2})*,\d{3}", card["value_text"])
    assert card["value_words"].endswith("lakh")


def test_value_kinds() -> None:
    assert value_kind(Ratio(total("a"), total("b"), scale=100), ()) == "percent"
    assert value_kind(Measure(Op.DISTINCT_COUNT, "id"), ()) == "count"
    assert value_kind(total("x"), ()) == "number"


# --- the DAX in plain words --------------------------------------------------------------------------------------------


@pytest.mark.parametrize("lang", strings.SUPPORTED)
def test_the_dax_translation_joins_back_to_the_exact_dax(shop, lang) -> None:
    result, _ = shop
    formulas = [k.formula for k in (*result.kpi_report.all_kpis, *result.kpi_report.rejected_kpis) if k.formula]
    formulas += [
        DaxCompiler("T").compile(latest_total("on_hand", "day")),
        DaxCompiler("T").compile(Measure(Op.SUM, "s", (Filter("r", Compare.EQ, "W"), Filter("d", Compare.EQ, 2024, DatePart.YEAR)), last_by="d")),
        DaxCompiler("T").compile(Ratio(Measure(Op.SUM, "a"), Measure(Op.COUNT), scale=100)),
    ]
    for dax in formulas:
        lines = translate(dax, lang)
        assert "".join(line.code for line in lines).replace(" ", "") == dax.replace(" ", ""), dax
        assert any(line.text for line in lines)


def test_the_plain_words_name_the_function_and_the_column() -> None:
    lines = translate("DIVIDE(SUM('t'[Sales]), DISTINCTCOUNT('t'[Order ID]))")
    texts = [line.text for line in lines if line.text]
    assert any("Divide the first by the second" in t for t in texts)
    assert "Add up Sales" in texts and "Count the different values of Order ID" in texts


def test_english_words_are_exactly_the_reverse_engine_description() -> None:
    exprs = [
        total("a"), Measure(Op.COUNT), Measure(Op.AVERAGE, "p", (Filter("r", Compare.IN, ("N", "S")),)),
        Ratio(total("a"), total("b"), scale=100), latest_total("s", "d"),
        Measure(Op.SUM, "a", Filter("d", Compare.GE, 3, DatePart.MONTH)),
    ]
    for expr in exprs:
        assert describe_i18n(expr, "en") == describe_en(expr)
        assert describe_i18n(expr, "hi") != describe_i18n(expr, "en")


# --- the check-it-yourself fact ----------------------------------------------------------------------------------------


@pytest.fixture
def sales_by_month() -> pd.DataFrame:
    rng = np.random.default_rng(1)
    dates = pd.date_range("2024-01-01", "2024-06-30", freq="D")
    return pd.DataFrame({"date": dates, "amount": [100.0 if d.month == 4 else 10.0 for d in dates], "store": rng.choice(["N", "S"], len(dates))})


def test_the_spot_check_is_the_best_month_computed_with_the_same_formula(sales_by_month) -> None:
    expr = total("amount")
    spot = best_month(expr, sales_by_month, "date")
    assert spot.label == "April 2024" and spot.kind == "best_month"
    assert spot.value == sales_by_month.loc[sales_by_month["date"].dt.month == 4, "amount"].sum()
    assert [f["column"] for f in spot.filter_ir] == ["date", "date"] and spot.filter_ir[0]["part"] == "year"
    # the value is the KPI's own expression with the filter added, so the DAX of that is checkable too
    from app.intelligence.kpi.transform import restrict

    assert "YEAR(" in DaxCompiler("T").compile(restrict(expr, spot.filters))


def test_without_enough_months_it_falls_back_to_the_biggest_category(sales_by_month) -> None:
    short = sales_by_month[sales_by_month["date"] < "2024-02-15"]
    spot = build_spot_check(total("amount"), short, "date", "store")
    assert spot.kind == "biggest_category" and spot.label in ("N", "S")
    assert spot.value == max(short.groupby("store")["amount"].sum())


def test_no_date_and_no_dimension_means_no_spot_check(sales_by_month) -> None:
    assert build_spot_check(total("amount"), sales_by_month, None, None) is None
    assert biggest_category(total("amount"), sales_by_month.assign(store="N"), "store") is None


# --- confidence --------------------------------------------------------------------------------------------------------


def test_confidence_counts_the_negatives(shop) -> None:
    result, _ = shop
    for kpi in result.kpi_report.all_kpis:
        level, reasons = confidence(kpi)
        assert level in ("high", "medium", "low") and reasons
    clean = next(k for k in result.kpi_report.all_kpis if k.name == "Total Sales Revenue")
    assert confidence(clean)[0] == "high"
    from dataclasses import replace

    assert confidence(replace(clean, warnings=("check this",)))[0] == "medium"
    assert confidence(replace(clean, warnings=("check this",), useful=False))[0] == "low"


# --- paging ------------------------------------------------------------------------------------------------------------


def test_the_rows_that_went_in_can_be_paged_through(shop) -> None:
    card, kpi, frame = card_for(shop)
    first = rows_page(kpi.expression, frame, 0, 50)
    second = rows_page(kpi.expression, frame, 50, 50)
    assert first["total"] == len(frame) and len(first["rows"]) == 50 and second["rows"][0]["row"] != first["rows"][0]["row"]
    cols, sample, used = sample_rows(kpi.expression, frame)
    assert used == first["total"] and cols == ["amount"] and sample[0] == first["rows"][0]


# --- optional rewording ------------------------------------------------------------------------------------------------


class FakeModel:
    """A model that rewords by tagging each number with the fact it came from (what a good answer looks like)."""

    def __init__(self, mode="good") -> None:
        self.mode, self.calls = mode, 0
        self.messages = SimpleNamespace(create=self.create)

    def create(self, **kwargs):
        self.calls += 1
        prompt = kwargs["messages"][0]["content"]
        facts = dict(re.findall(r"^(F\d+): .*? = (.*)$", prompt, re.M))
        fields = json.loads(prompt.split("Texts to rewrite (JSON):\n")[1])
        out = {}
        for key, text in fields.items():
            for fid, shown in facts.items():
                text = text.replace(shown, f"{shown} [{fid}]")
            out[key] = "In simple words: " + text
        if self.mode == "invented":
            out["how"] = "About 9,999,999 [F1]"
        if self.mode == "untagged":
            out["rows.summary"] = out["rows.summary"].replace(" [F2]", "").replace(" [F3]", "")
        reply = json.dumps(out, ensure_ascii=False)
        return SimpleNamespace(content=[SimpleNamespace(type="text", text=reply)], stop_reason="end_turn")


def test_without_a_model_the_card_is_returned_unchanged_and_says_so(shop) -> None:
    card, kpi, _ = card_for(shop)
    out = CardRephraser(client=None).rephrase(card, "money")
    assert out["rephrased"] is False and out["how"] == card["how"]


def test_a_rewording_whose_numbers_all_check_out_replaces_the_text(shop) -> None:
    card, kpi, frame = card_for(shop)
    model = FakeModel()
    out = CardRephraser(client=model).rephrase(card, value_kind(kpi.expression, kpi.trace.additivity))
    assert model.calls == 1 and out["rephrased"] is True
    assert out["how"].startswith("In simple words:") and "[F" not in out["how"]  # tags are stripped
    assert out["rows"]["summary"].startswith("In simple words:")
    assert out["value"] == card["value"] and out["facts"] == card["facts"]  # numbers are never touched


@pytest.mark.parametrize("mode", ["invented", "untagged"])
def test_a_rewording_with_a_wrong_or_uncited_number_is_refused_and_the_original_kept(shop, mode) -> None:
    card, kpi, _ = card_for(shop)
    out = CardRephraser(client=FakeModel(mode)).rephrase(card, value_kind(kpi.expression, kpi.trace.additivity))
    assert out["rephrased"] is False and out["how"] == card["how"] and out["rephrase_note"].startswith("Showing the original wording")


def test_a_broken_model_never_breaks_the_card(shop) -> None:
    card, kpi, _ = card_for(shop)

    class Broken:
        messages = SimpleNamespace(create=lambda **k: (_ for _ in ()).throw(RuntimeError("down")))

    out = CardRephraser(client=Broken()).rephrase(card, "money")
    assert out["rephrased"] is False and out["how"] == card["how"]


def test_the_spot_check_value_equals_the_formula_with_the_filter_added(sales_by_month) -> None:
    from app.intelligence.kpi.compilers import PandasCompiler
    from app.intelligence.kpi.transform import restrict

    for expr in (total("amount"), Ratio(total("amount"), Measure(Op.COUNT)), latest_total("amount", "date")):
        for spot in (best_month(expr, sales_by_month, "date"), biggest_category(expr, sales_by_month, "store")):
            assert spot.value == pytest.approx(PandasCompiler().evaluate(restrict(expr, spot.filters), sales_by_month))


def test_whole_quantities_read_as_whole_numbers_but_money_keeps_its_paise() -> None:
    assert format_value(476.0, "number", None) == "476"
    assert format_value(476.5, "number", None) == "476.50"
    assert format_value(476.0, "money", None) == "476.00" and format_value(476.0, "money", "INR") == "₹476.00"
