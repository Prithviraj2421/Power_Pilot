"""Every column gets one aggregation class, with a reason, a confidence and all the evidence."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from app.intelligence.kpi.additivity import Additivity, classify_columns

from tests.kpi.nonsense_data import TRUTH, nonsense_frame, profiled


@pytest.fixture(scope="module")
def classes():
    df = nonsense_frame()
    profile, entities = profiled(df)
    return classify_columns(profile, df, entities), profile


@pytest.mark.parametrize(("column", "expected"), sorted(TRUTH.items()))
def test_each_column_of_the_shop_table_gets_the_right_class(classes, column, expected) -> None:
    info = classes[0][column]
    assert info.klass.value == expected, info.to_dict()
    assert info.confidence >= 0.6, info.to_dict()  # firm enough for the gate to act on
    assert info.reason and info.evidence


def test_the_verdict_is_stamped_on_the_column_profile(classes) -> None:
    by_name = {c.name: c for c in classes[1].columns}
    assert by_name["unit_price"].additivity.klass is Additivity.NON_ADDITIVE
    assert by_name["product"].additivity is None  # only numeric columns are classified


def test_all_evidence_is_recorded_and_json_ready(classes) -> None:
    info = classes[0]["unit_price"].to_dict()
    kinds = {e["kind"] for e in info["evidence"]}
    # the name, the per-item repeat, and quantity x price = amount all said so
    assert {"name_non_additive", "repeats_per_item", "unit_times_count"} <= kinds
    assert all({"kind", "class", "weight", "params", "text"} <= set(e) for e in info["evidence"])


def test_the_unit_price_is_found_even_when_the_name_gives_nothing_away() -> None:
    df = nonsense_frame().rename(columns={"unit_price": "v1", "amount": "v2"})
    profile, entities = profiled(df)
    info = classify_columns(profile, df, entities)["v1"]
    assert info.klass is Additivity.NON_ADDITIVE
    assert {e.kind for e in info.evidence} >= {"repeats_per_item", "unit_times_count"}
    assert classify_columns(profile, df, entities)["v2"].klass is Additivity.ADDITIVE  # the line total


def test_a_total_price_is_a_line_total_not_a_per_item_price() -> None:
    df = nonsense_frame().rename(columns={"amount": "total_price"}).drop(columns=["unit_price"])
    profile, entities = profiled(df)
    assert classify_columns(profile, df, entities)["total_price"].klass is Additivity.ADDITIVE


def test_a_per_item_cost_is_not_a_cost() -> None:
    df = nonsense_frame().rename(columns={"unit_price": "cost_per_unit"})
    profile, entities = profiled(df)
    assert classify_columns(profile, df, entities)["cost_per_unit"].klass is Additivity.NON_ADDITIVE


def test_a_stock_with_no_date_column_is_just_a_snapshot() -> None:
    df = nonsense_frame().drop(columns=["date"])
    profile, entities = profiled(df)
    info = classify_columns(profile, df, entities)["stock_on_hand"]
    assert info.klass is Additivity.ADDITIVE
    assert "snapshot_no_date" in {e.kind for e in info.evidence}


def test_fractions_between_zero_and_one_are_not_added() -> None:
    rng = np.random.default_rng(1)
    df = pd.DataFrame({"share_x": rng.uniform(0, 1, 60).round(3), "orders": rng.integers(1, 50, 60)})
    profile, entities = profiled(df)
    info = classify_columns(profile, df, entities)["share_x"]
    assert info.klass is Additivity.NON_ADDITIVE and "range_fraction" in {e.kind for e in info.evidence}


def test_a_number_of_units_is_a_count_not_an_identifier() -> None:
    df = pd.DataFrame({"number_of_units": np.arange(1, 41) % 7 + 1, "invoice_number": np.arange(1000, 1040)})
    profile, entities = profiled(df)
    out = classify_columns(profile, df, entities)
    assert out["number_of_units"].klass is not Additivity.IDENTIFIER
    assert out["invoice_number"].klass is Additivity.IDENTIFIER


def test_a_column_nobody_can_judge_stays_additive_at_low_confidence() -> None:
    df = pd.DataFrame({"zzz": np.random.default_rng(3).normal(100, 20, 50).round(1), "yyy": np.random.default_rng(4).integers(0, 9, 50)})
    profile, entities = profiled(df)
    info = classify_columns(profile, df, entities)["zzz"]
    assert info.klass is Additivity.ADDITIVE and info.confidence < 0.6
    assert {e.kind for e in info.evidence} <= {"no_evidence", "entity"}  # at most the detector's weak "revenue" guess


def test_ties_fall_to_the_class_that_refuses_to_sum() -> None:
    from app.intelligence.kpi.additivity import Evidence, _decide

    info = _decide("x", [Evidence("a", Additivity.ADDITIVE, 3.0), Evidence("b", Additivity.NON_ADDITIVE, 3.0)])
    assert info.klass is Additivity.NON_ADDITIVE


def test_camel_case_names_are_read_word_by_word() -> None:
    """Found by the benchmark: `UnitPrice` of the online-retail data was summed as "Total Sales Revenue" because
    whole-token matching could not see "price" inside it."""
    rng = np.random.default_rng(8)
    n = 80
    df = pd.DataFrame({"Quantity": rng.integers(1, 9, n), "UnitPrice": rng.uniform(1, 40, n).round(2), "CustomerID": rng.integers(10000, 20000, n)})
    profile, entities = profiled(df)
    out = classify_columns(profile, df, entities)
    assert out["UnitPrice"].klass is Additivity.NON_ADDITIVE and out["UnitPrice"].confidence >= 0.6
    assert out["CustomerID"].klass is Additivity.IDENTIFIER
    assert out["Quantity"].klass is Additivity.ADDITIVE


def test_the_detectors_weak_revenue_guess_alone_never_makes_a_column_firmly_additive() -> None:
    df = pd.DataFrame({"zzz": np.random.default_rng(3).normal(100, 20, 50).round(1)})
    profile, entities = profiled(df)
    info = classify_columns(profile, df, entities)["zzz"]
    assert info.klass is Additivity.ADDITIVE and info.confidence < 0.6


# --- codes, calendar parts and measurements (found by the benchmark's two-sided classifier check) --------------------------


def _classes(columns: dict, n: int = 120):
    rng = np.random.default_rng(21)
    df = pd.DataFrame({name: make(rng, n) for name, make in columns.items()})
    profile, entities = profiled(df)
    return classify_columns(profile, df, entities)


def test_calendar_parts_and_coded_categories_are_not_added() -> None:
    out = _classes(
        {
            "Month": lambda r, n: r.integers(1, 13, n),
            "season": lambda r, n: r.integers(1, 5, n),
            "hr": lambda r, n: r.integers(0, 24, n),
            "Education": lambda r, n: r.integers(1, 5, n),
            "X6": lambda r, n: r.integers(-2, 9, n),  # no name to go on: eleven whole numbers is a code
        }
    )
    for column, info in out.items():
        assert info.klass is Additivity.NON_ADDITIVE and info.confidence >= 0.6, (column, info.to_dict())
    assert "few_codes" in {e.kind for e in out["X6"].evidence}


def test_small_counts_and_quantities_stay_additive() -> None:
    out = _classes(
        {
            "qty": lambda r, n: r.integers(1, 9, n),
            "num_procedures": lambda r, n: r.integers(0, 7, n),
            "number_of_children": lambda r, n: r.integers(0, 5, n),
            "weight": lambda r, n: r.uniform(50, 5000, n).round(1),  # a shipped weight is a real total in logistics
        }
    )
    for column, info in out.items():
        assert info.klass is Additivity.ADDITIVE, (column, info.to_dict())
    assert "few_codes" not in {e.kind for e in out["qty"].evidence}


def test_number_abbreviations_name_an_identifier_only_next_to_a_numbered_thing() -> None:
    out = _classes(
        {
            "patient_nbr": lambda r, n: r.integers(100000, 999999, n),
            "phone_number": lambda r, n: r.integers(9_000_000_000, 9_999_999_999, n),
            "invoice_no": lambda r, n: r.integers(1000, 9999, n),
            "nbr_of_items": lambda r, n: r.integers(1, 400, n),
        }
    )
    assert [out[c].klass for c in ("patient_nbr", "phone_number", "invoice_no")] == [Additivity.IDENTIFIER] * 3
    assert out["nbr_of_items"].klass is not Additivity.IDENTIFIER
