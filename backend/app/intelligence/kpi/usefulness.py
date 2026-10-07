"""Is a verified, sensible KPI worth showing? A 0-1 score with the reasons, so the best ones go first.

A KPI is more useful when it varies across the main dimension or over time (coefficient of variation), covers most rows,
is not constant, and is not a near-duplicate of a simpler KPI (|correlation| > 0.98 across the same groups: the simpler
one is kept). Constant, mostly-blank and near-duplicate KPIs are marked ``useful=False``: they stay listed (they are
correct) but sort last and are never primary. Barely varying ones only score lower.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, replace
from typing import Optional, Sequence

import numpy as np
import pandas as pd

from app.common.date_parse import parse_dates_robust
from app.common.enums import PhysicalType
from app.core.config import get_settings
from app.intelligence.kpi.compilers import PandasCompiler
from app.intelligence.kpi.ir import Difference, Expr, Ratio
from app.intelligence.kpi.reasons import Reason, reason
from app.intelligence.kpi.trace import account_rows
from app.intelligence.kpi.transform import map_measures, measures_of
from app.models.dataset_profile import DatasetProfile

MAX_GROUPS = 30
MAX_MONTHS = 36
MIN_MONTHS = 3
DUPLICATE_CORRELATION = 0.98
MIN_GROUPS_FOR_CORRELATION = 5
SPARSE_SHARE = 0.5
MOSTLY_BLANK_SHARE = 0.1
_CV_FULL_MARKS = 0.5  # a spread of half the average is as informative as it needs to be
_TEXTUAL = {PhysicalType.CATEGORICAL, PhysicalType.TEXT}

_PANDAS = PandasCompiler()


@dataclass(frozen=True)
class Usefulness:
    score: float
    useful: bool
    reasons: tuple[Reason, ...]


@dataclass
class _Series:
    values: dict[object, float]

    def cv(self, minimum: int) -> Optional[float]:
        numbers = np.array([v for v in self.values.values() if v is not None and math.isfinite(v)], dtype=float)
        if len(numbers) < minimum:
            return None
        mean, spread = float(numbers.mean()), float(numbers.std(ddof=1)) if len(numbers) > 1 else 0.0
        if spread < 1e-12:
            return 0.0
        return spread / abs(mean) if abs(mean) > 1e-12 else math.inf


def complexity(expr: Expr) -> int:
    """How many parts it has (measures, filters, ratios): the simpler of two near-duplicates is kept."""
    parts = sum(1 + len(m.filters) + (1 if m.last_by else 0) for m in measures_of(expr))
    return parts + (1 if isinstance(expr, (Ratio, Difference)) else 0)


def main_dimension(profile: DatasetProfile, df: pd.DataFrame) -> Optional[str]:
    """The first descriptive column with 2-30 different values and few blanks: what a manager would split the numbers by."""
    for column in profile.columns:
        if column.physical_type not in _TEXTUAL or column.identifier or column.name not in df.columns:
            continue
        series = df[column.name]
        distinct = series.nunique(dropna=True)
        if 2 <= distinct <= MAX_GROUPS and series.notna().mean() >= 0.9:
            return column.name
    return None


def _parts_by_dimension(df: pd.DataFrame, dimension: Optional[str]) -> list[tuple[object, pd.DataFrame]]:
    if not dimension:
        return []
    return [(key, part) for key, part in df.groupby(dimension, dropna=True, sort=True)]


def _parts_by_month(df: pd.DataFrame, date_column: Optional[str]) -> list[tuple[object, pd.DataFrame]]:
    if not date_column or date_column not in df.columns:
        return []
    months = parse_dates_robust(df[date_column]).dt.to_period("M")
    keep = sorted(months.dropna().unique())[-MAX_MONTHS:]
    return [(str(m), df[months == m]) for m in keep]


def _series(expr: Expr, parts: Sequence[tuple[object, pd.DataFrame]]) -> _Series:
    values: dict[object, float] = {}
    for key, part in parts:
        try:
            value = _PANDAS.evaluate(expr, part)
        except Exception:  # a group where the KPI cannot be computed simply does not count
            value = None
        if value is not None and math.isfinite(value):
            values[key] = value
    return _Series(values)


def _coverage(expr: Expr, df: pd.DataFrame) -> float:
    """Share of rows with a value in every column the KPI reads (filters and last-value ignored: they narrow by design)."""
    plain = map_measures(expr, lambda m: replace(m, filters=(), last_by=None))
    account = account_rows(plain, df)
    return account.used / account.total if account.total else 0.0


def assess(
    kpis: Sequence[tuple[str, Expr]],
    df: pd.DataFrame,
    profile: DatasetProfile,
    date_column: Optional[str],
) -> dict[str, Usefulness]:
    """Score each (name, expression); ``kpis`` should be in the order they would otherwise be shown (ties keep it)."""
    minimum_cv = get_settings().usefulness_min_cv
    dimension = main_dimension(profile, df)
    by_dimension = _parts_by_dimension(df, dimension)
    by_month = _parts_by_month(df, date_column)

    dimension_series = {name: _series(expr, by_dimension) for name, expr in kpis}
    month_series = {name: _series(expr, by_month) for name, expr in kpis} if len(by_month) >= MIN_MONTHS else {}

    duplicates = _duplicates(kpis, dimension_series, month_series)
    out: dict[str, Usefulness] = {}
    for name, expr in kpis:
        reasons: list[Reason] = []
        cvs: list[tuple[float, str]] = []
        dim_cv = dimension_series[name].cv(2) if dimension else None
        if dim_cv is not None:
            cvs.append((dim_cv, "dimension"))
        month_cv = month_series[name].cv(MIN_MONTHS) if name in month_series else None
        if month_cv is not None:
            cvs.append((month_cv, "month"))

        useful = True
        if not cvs:
            variation = 0.5
            reasons.append(reason("use.few_groups"))
        else:
            cv, source = max(cvs)
            if cv < 1e-9:
                variation, useful = 0.0, False
                reasons.append(reason("use.constant"))
            elif cv < minimum_cv:
                variation = cv / minimum_cv * 0.3
                reasons.append(reason("use.low_variation", cv=cv))
            else:
                variation = min(1.0, cv / _CV_FULL_MARKS)
                if source == "dimension":
                    reasons.append(reason("use.varies", dimension=dimension, cv=min(cv, 99.0)))
                else:
                    reasons.append(reason("use.varies_over_time", cv=min(cv, 99.0)))

        coverage = _coverage(expr, df)
        if coverage < SPARSE_SHARE:
            reasons.append(reason("use.sparse", share=coverage))
            if coverage < MOSTLY_BLANK_SHARE:
                useful = False
        else:
            reasons.append(reason("use.coverage", share=coverage))

        unique = 1.0
        if name in duplicates:
            other, correlation = duplicates[name]
            unique, useful = 0.0, False
            reasons.append(reason("use.duplicate_of", other=other, corr=correlation))

        score = 0.0 if not useful and variation == 0.0 else 0.45 * variation + 0.30 * coverage + 0.25 * unique
        if not useful:
            score *= 0.5
        out[name] = Usefulness(round(max(0.0, min(1.0, score)), 3), useful, tuple(reasons))
    return out


def _aligned_correlation(a: _Series, b: _Series) -> Optional[float]:
    keys = [k for k in a.values if k in b.values]
    if len(keys) < MIN_GROUPS_FOR_CORRELATION:
        return None
    x = np.array([a.values[k] for k in keys])
    y = np.array([b.values[k] for k in keys])
    if x.std() < 1e-12 or y.std() < 1e-12:
        return None
    return float(np.corrcoef(x, y)[0, 1])


def _duplicates(
    kpis: Sequence[tuple[str, Expr]], dimension_series: dict[str, _Series], month_series: dict[str, _Series]
) -> dict[str, tuple[str, float]]:
    """{dropped KPI: (kept KPI, correlation)}. Simpler KPIs are kept; equal complexity keeps the earlier one."""
    if len(kpis) > 60:
        return {}
    order = sorted(range(len(kpis)), key=lambda i: (complexity(kpis[i][1]), i))
    kept: list[str] = []
    dropped: dict[str, tuple[str, float]] = {}
    for index in order:
        name = kpis[index][0]
        for keeper in kept:
            for series in (dimension_series, month_series):
                if name not in series or keeper not in series:
                    continue
                correlation = _aligned_correlation(series[name], series[keeper])
                if correlation is not None and abs(correlation) > DUPLICATE_CORRELATION:
                    dropped[name] = (keeper, correlation)
                    break
            if name in dropped:
                break
        if name not in dropped:
            kept.append(name)
    return dropped
