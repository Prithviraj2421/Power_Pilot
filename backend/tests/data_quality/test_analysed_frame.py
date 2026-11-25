"""The "analysed" table: the data as read (numbers, dates and categories parsed), with nothing filled in and nothing dropped.

Cleaning fills blanks with a median and removes duplicate rows, which is right for statistics and wrong for a total: a KPI computed on it counted values the
person never had (a benchmark file with 7 unreadable amounts reported 130,484 where the real total was about 106,000-109,000). KPIs, charts, decisions
and the Power BI export use this table; statistics keep using the cleaned one.
"""
import math

import pandas as pd

from app.data_quality.preparation_engine import DataPreparationEngine


def frame() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "order": ["A1", "A2", "A3", "A4", "A4"],
            "amount": ["1,200.50", "2,000.00", "oops", "3,500.25", "3,500.25"],
            "region": ["N", "S", "E", "W", "W"],
        }
    )


def test_the_analysed_table_reads_numbers_but_fills_nothing_and_drops_nothing() -> None:
    analysed, cleaned, _ = DataPreparationEngine().prepare_with_analysed(frame())

    assert list(analysed["amount"].iloc[:2]) == [1200.5, 2000.0]  # text read as numbers
    assert math.isnan(analysed["amount"].iloc[2])  # "oops" is left blank, not replaced by a made-up value
    assert len(analysed) == 5  # the duplicate row is still there
    assert analysed["amount"].sum() == 1200.5 + 2000.0 + 3500.25 + 3500.25

    assert len(cleaned) == 4  # the cleaned table still removes it
    assert cleaned["amount"].isna().sum() == 0  # and still fills the gap, for statistics


def test_cells_that_could_not_be_read_are_reported_not_hidden() -> None:
    _, _, report = DataPreparationEngine().prepare_with_analysed(frame())

    entries = [e for e in report.audit_trail if e.action_type == "LEFT_BLANK_UNREADABLE"]
    assert [(e.column_name, e.rows_affected) for e in entries] == [("amount", 1)]


def test_prepare_still_returns_the_cleaned_frame_only() -> None:
    cleaned, report = DataPreparationEngine().prepare(frame())

    assert len(cleaned) == 4 and report.cleaned_rows == 4
