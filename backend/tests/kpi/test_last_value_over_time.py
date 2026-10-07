"""Last value over time (``Measure.last_by``): a stock is added up across items, never across time."""

from __future__ import annotations

import random

import pandas as pd
import pytest

from app.intelligence.kpi.compilers import DaxCompiler, PandasCompiler
from app.intelligence.kpi.ir import Compare, Filter, Measure, Op, Ratio, columns_of, latest_total, total
from app.intelligence.kpi.verification import verify
from app.reverse.describe import describe, shape_of

from tests.kpi.dax_oracle import evaluate_dax
from tests.kpi.test_dax_pandas_agreement import agree, rows_of

DAX = DaxCompiler("Stock")
PANDAS = PandasCompiler()


@pytest.fixture
def stock() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "day": pd.to_datetime(["2024-01-01", "2024-01-01", "2024-01-02", "2024-01-02", "2024-01-03", "2024-01-03"]),
            "item": ["a", "b", "a", "b", "a", "b"],
            "shop": ["N", "N", "N", "N", "S", "S"],
            "on_hand": [10.0, 20.0, 12.0, 18.0, 5.0, None],
        }
    )


def test_it_sums_across_items_on_the_latest_date_only(stock) -> None:
    # the 3rd has a value only for item a (b is blank), and it is still the latest date with a value
    assert PANDAS.evaluate(latest_total("on_hand", "day"), stock) == 5.0
    assert PANDAS.evaluate(total("on_hand"), stock) == 65.0  # what SUM over time would (wrongly) say


def test_filters_are_applied_before_the_latest_date_is_chosen(stock) -> None:
    north = Measure(Op.SUM, "on_hand", Filter("shop", Compare.EQ, "N"), last_by="day")
    assert PANDAS.evaluate(north, stock) == 30.0  # the 2nd, not the 3rd: the 3rd is not in shop N


def test_dax_nests_the_filters_around_the_last_value(stock) -> None:
    plain = DAX.compile(latest_total("on_hand", "day"))
    assert plain == "CALCULATE(SUM('Stock'[on_hand]), LASTNONBLANK('Stock'[day], CALCULATE(SUM('Stock'[on_hand]))))"
    north = DAX.compile(Measure(Op.SUM, "on_hand", Filter("shop", Compare.EQ, "N"), last_by="day"))
    assert north.startswith("CALCULATE(CALCULATE(SUM(") and north.endswith("'Stock'[shop] = \"N\")")


def test_the_independent_oracle_agrees_with_pandas(stock) -> None:
    for measure in (
        latest_total("on_hand", "day"),
        Measure(Op.SUM, "on_hand", Filter("shop", Compare.EQ, "N"), last_by="day"),
        Measure(Op.AVERAGE, "on_hand", last_by="day"),
        Measure(Op.MAX, "on_hand", Filter("shop", Compare.NE, "S"), last_by="day"),
        Ratio(latest_total("on_hand", "day"), Measure(Op.COUNT)),
    ):
        expected = PANDAS.evaluate(measure, stock)
        actual = evaluate_dax(DAX.compile(measure), rows_of(stock))
        assert agree(expected, actual), (DAX.compile(measure), expected, actual)


def test_it_only_makes_sense_for_numeric_aggregates() -> None:
    with pytest.raises(ValueError, match="last value over time"):
        Measure(Op.DISTINCT_COUNT, "item", last_by="day")


def test_the_date_column_counts_as_a_column_the_kpi_reads() -> None:
    assert columns_of(latest_total("on_hand", "day")) == ("on_hand", "day")


def test_verify_requires_a_real_date_column(stock) -> None:
    assert verify(latest_total("on_hand", "day"), stock, "Stock").verified
    bad = verify(latest_total("on_hand", "item"), stock, "Stock")
    assert not bad.verified and "date" in bad.note or "dates" in bad.note


def test_text_dates_are_allowed_but_noted(stock) -> None:
    text = stock.assign(day=stock["day"].dt.strftime("%Y-%m-%d"))
    result = verify(latest_total("on_hand", "day"), text, "Stock")
    assert result.verified and "holds dates as text" in result.note
    assert result.value == 5.0


def test_it_is_described_in_words_and_has_its_own_shape() -> None:
    assert "latest day that has a value" in describe(latest_total("on_hand", "day"))
    assert shape_of(latest_total("on_hand", "day")) != shape_of(total("on_hand"))


@pytest.mark.parametrize("seed", range(8))
def test_random_last_values_agree_between_pandas_and_the_dax_oracle(seed: int) -> None:
    rng = random.Random(seed)
    for _ in range(40):
        rows = rng.choice([1, 3, 10, 60])
        frame = pd.DataFrame(
            {
                "day": pd.to_datetime([f"2024-01-{rng.randint(1, 6):02d}" for _ in range(rows)]),
                "region": [rng.choice(["N", "S", "E"]) for _ in range(rows)],
                "level": [None if rng.random() < 0.25 else float(rng.randint(0, 9)) for _ in range(rows)],
            }
        )
        flt = Filter("region", rng.choice([Compare.EQ, Compare.NE]), rng.choice(["N", "S"])) if rng.random() < 0.5 else None
        measure = Measure(rng.choice([Op.SUM, Op.AVERAGE, Op.MIN, Op.MAX]), "level", flt, last_by="day")
        expected = PANDAS.evaluate(measure, frame)
        actual = evaluate_dax(DAX.compile(measure), rows_of(frame))
        assert agree(expected, actual), f"{DAX.compile(measure)}\n pandas={expected!r} oracle={actual!r}"
