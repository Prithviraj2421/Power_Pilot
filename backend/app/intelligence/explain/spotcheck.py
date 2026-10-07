"""One fact an owner can check from memory, computed with the SAME expression as the KPI (restricted to a month or a category).

Best month first (needs a date column and at least three months with enough rows), else the biggest category of the main
dimension. The answer is the KPI's own formula with a filter added, never a separate calculation, so if the owner says
"no, that is wrong" the doubt falls on the formula and its columns, which is exactly what the fix flow offers to change.
"""

from __future__ import annotations

import calendar
import math
from dataclasses import dataclass
from typing import Any, Optional

import pandas as pd

from app.common.date_parse import parse_dates_robust
from app.intelligence.kpi.compilers import PandasCompiler
from app.intelligence.kpi.ir import Compare, DatePart, Expr, Filter
from app.reverse.describe import _filter_dict

MIN_MONTHS = 3
MIN_ROWS_IN_PERIOD = 5

_PANDAS = PandasCompiler()


@dataclass(frozen=True)
class SpotCheck:
    kind: str  # "best_month" | "biggest_category"
    label: str  # "March 2024" or the category
    value: float
    filters: tuple[Filter, ...]
    rows: int
    extra: dict[str, Any]

    @property
    def filter_ir(self) -> list[dict]:
        return [_filter_dict(f) for f in self.filters]


def _best(candidates: list[tuple[str, float, tuple[Filter, ...], int]]) -> Optional[tuple[str, float, tuple[Filter, ...], int]]:
    usable = [c for c in candidates if math.isfinite(c[1])]
    return max(usable, key=lambda c: c[1]) if usable else None


def best_month(expr: Expr, df: pd.DataFrame, date_column: str) -> Optional[SpotCheck]:
    dates = parse_dates_robust(df[date_column])
    periods = dates.dt.to_period("M")
    found: list[tuple[str, float, tuple[Filter, ...], int]] = []
    for period in sorted(periods.dropna().unique()):
        part = df[periods == period]
        if len(part) < MIN_ROWS_IN_PERIOD:
            continue
        filters = (
            Filter(date_column, Compare.EQ, int(period.year), DatePart.YEAR),
            Filter(date_column, Compare.EQ, int(period.month), DatePart.MONTH),
        )
        # the rows of that month are already in hand, so the formula is evaluated on them: the same value as the
        # formula with ``filters`` added (a test pins that), without re-reading every date for every month
        value = _PANDAS.evaluate(expr, part)
        if value is not None:
            found.append((f"{calendar.month_name[period.month]} {period.year}", value, filters, len(part)))
    if len(found) < MIN_MONTHS:
        return None
    best = _best(found)
    if best is None:
        return None
    label, value, filters, rows = best
    return SpotCheck("best_month", label, value, filters, rows, {"months": len(found)})


def biggest_category(expr: Expr, df: pd.DataFrame, dimension: str) -> Optional[SpotCheck]:
    found: list[tuple[str, float, tuple[Filter, ...], int]] = []
    for key, part in df.groupby(dimension, dropna=True):
        if len(part) < 2:
            continue
        filters = (Filter(dimension, Compare.EQ, key if isinstance(key, (int, float, bool)) else str(key)),)
        value = _PANDAS.evaluate(expr, part)
        if value is not None:
            found.append((str(key), value, filters, len(part)))
    if len(found) < 2:
        return None
    best = _best(found)
    if best is None:
        return None
    label, value, filters, rows = best
    return SpotCheck("biggest_category", label, value, filters, rows, {"dimension": dimension, "groups": len(found)})


def build_spot_check(expr: Expr, df: pd.DataFrame, date_column: Optional[str], dimension: Optional[str]) -> Optional[SpotCheck]:
    if date_column and date_column in df.columns:
        check = best_month(expr, df, date_column)
        if check:
            return check
    if dimension and dimension in df.columns:
        return biggest_category(expr, df, dimension)
    return None
