"""The decision trace: what the KPI engine actually did, recorded as data while it worked.

Nothing here is written after the fact. The column resolver appends a ``RoleDecision`` each time it picks a column, the
additivity classifier leaves its evidence, each gate records its verdict, and row accounting counts real rows. The
explanation card is rendered from this and from the frame, and from nothing else.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Any, Optional

import numpy as np
import pandas as pd

from app.intelligence.kpi.compilers.pandas_compiler import as_dates, filter_mask
from app.intelligence.kpi.ir import Expr, Filter, Measure, Ratio
from app.intelligence.kpi.reasons import Reason, reason

MAX_EXAMPLES = 5


@dataclass(frozen=True)
class Consideration:
    """One column weighed for a role: its score tuple, why it fitted, and (if it lost) why."""

    column: str
    score: tuple[float, ...]
    evidence: tuple[Reason, ...] = ()
    rejected: Optional[Reason] = None


@dataclass(frozen=True)
class RoleDecision:
    role: str
    chosen: Optional[str]
    considered: tuple[Consideration, ...] = ()
    set_by: str = "detected"  # "detected" or "you"

    def alternatives(self) -> tuple[str, ...]:
        """Columns that could take this role instead (the ones that matched something, best first)."""
        return tuple(c.column for c in self.considered if c.column != self.chosen and c.score and max(c.score) > 0)


@dataclass(frozen=True)
class Gate:
    name: str  # "correct" | "sensible" | "engine"
    passed: bool
    reasons: tuple[Reason, ...] = ()


@dataclass(frozen=True)
class Skipped:
    reason: Reason
    count: int
    examples: tuple[int, ...] = ()  # row labels of the cleaned frame, at most MAX_EXAMPLES


@dataclass(frozen=True)
class RowAccount:
    total: int
    used: int
    skipped: tuple[Skipped, ...] = ()


@dataclass(frozen=True)
class KPITrace:
    question: str = ""
    roles: tuple[RoleDecision, ...] = ()
    additivity: tuple[dict[str, Any], ...] = ()
    gates: tuple[Gate, ...] = ()
    rows: Optional[RowAccount] = None
    computed_value: Optional[float] = None
    engine_check: Optional[Gate] = None
    notes: tuple[Reason, ...] = ()  # rewrites, fixes, forced choices
    warnings: tuple[Reason, ...] = ()
    basis: str = "analysed"  # the frame the numbers refer to: "analysed" (the data as read), "cleaned" or "source"
    key: str = ""  # the key of the plugin candidate that produced it (what a person's fix is stored under)

    def with_(self, **changes: Any) -> "KPITrace":
        return replace(self, **changes)


def _measures(expr: Expr) -> list[Measure]:
    if isinstance(expr, Measure):
        return [expr]
    if isinstance(expr, Ratio):
        return _measures(expr.numerator) + _measures(expr.denominator)
    return _measures(expr.minuend) + _measures(expr.subtrahend)


def _condition(flt: Filter) -> str:
    from app.reverse.describe import describe_filter

    return describe_filter(flt)


def _label(index: Any) -> int | str:
    return int(index) if isinstance(index, (int, np.integer)) else str(index)


def account_rows(expr: Expr, df: pd.DataFrame) -> RowAccount:
    """Which rows fed the KPI and which did not, with the reason and up to five example row labels per reason.

    A row is *used* when it passes every filter of every measure the expression reads and has a number in each
    aggregated column (and, for a last value, sits on the latest date). Each skipped row is counted once, under the
    first reason that applies, in the order: filtered out, blank, not a number, not on the latest date.
    """
    total = len(df)
    measures = _measures(expr)
    used = pd.Series(True, index=df.index)
    skipped: list[Skipped] = []

    def take(mask: pd.Series, why: Reason) -> None:
        nonlocal used
        lost = used & ~mask
        if lost.any():
            labels = tuple(_label(i) for i in df.index[lost][:MAX_EXAMPLES])
            skipped.append(Skipped(why, int(lost.sum()), labels))
            used = used & mask

    seen_filters: set[Filter] = set()
    for measure in measures:
        for flt in measure.filters:
            if flt in seen_filters:
                continue
            seen_filters.add(flt)
            take(filter_mask(df, flt), reason("rows.filtered_out", condition=_condition(flt)))
    seen_columns: set[str] = set()
    for measure in measures:
        column = measure.column
        if not column or column in seen_columns:
            continue
        seen_columns.add(column)
        series = df[column]
        blank = series.isna()
        take(~blank, reason("rows.blank", column=column))
        if measure.op.value in ("sum", "average", "min", "max"):
            numeric = pd.to_numeric(series, errors="coerce").notna() | blank
            take(numeric, reason("rows.not_number", column=column))
    for measure in measures:
        if measure.last_by:
            dates = as_dates(df[measure.last_by])
            counted = used & dates.notna()
            if counted.any():
                latest = dates[counted].max()
                take(dates == latest, reason("rows.not_latest", date=measure.last_by, latest=str(latest.date())))
            break
    return RowAccount(total=total, used=int(used.sum()), skipped=tuple(skipped))


def rows_used_mask(expr: Expr, df: pd.DataFrame) -> pd.Series:
    """The boolean mask of rows ``account_rows`` counts as used (for paging through them)."""
    mask = pd.Series(True, index=df.index)
    measures = _measures(expr)
    for measure in measures:
        for flt in measure.filters:
            mask &= filter_mask(df, flt)
    for measure in measures:
        if measure.column:
            mask &= df[measure.column].notna()
            if measure.op.value in ("sum", "average", "min", "max"):
                mask &= pd.to_numeric(df[measure.column], errors="coerce").notna()
    for measure in measures:
        if measure.last_by:
            dates = as_dates(df[measure.last_by])
            counted = mask & dates.notna()
            if counted.any():
                mask &= dates == dates[counted].max()
            else:
                mask &= False
            break
    return mask


__all__ = [
    "Consideration", "RoleDecision", "Gate", "Skipped", "RowAccount", "KPITrace",
    "account_rows", "rows_used_mask", "MAX_EXAMPLES",
]
