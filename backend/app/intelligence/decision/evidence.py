"""The facts a decision may rest on, each computed from the owner's data. Nothing here is a benchmark, a forecast or a template.

* ``kpi_movements``: a verified KPI's latest complete month against the month before (``kpi/baseline.period_baseline``).
* ``concentration``: how much of a total the biggest 20% of a dimension's values bring, computed by grouping the data.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Optional

import pandas as pd

from app.intelligence.kpi.baseline import period_baseline
from app.intelligence.kpi.ir import Measure, Op
from app.intelligence.kpi.usefulness import main_dimension
from app.models.dataset_profile import DatasetProfile
from app.models.kpi_report import KPIReport

TOP_SHARE_OF_GROUPS = 0.2
MIN_GROUPS = 5


@dataclass(frozen=True)
class Movement:
    kpi_name: str
    current: float
    previous: float
    change_pct: float
    text: str  # the baseline sentence exactly as the KPI shows it


@dataclass(frozen=True)
class Concentration:
    kpi_name: str
    column: str
    dimension: str
    groups: int
    top_count: int
    share: float  # 0-1: what the top groups bring of the total
    total: float
    top_names: tuple[str, ...]
    top_shares: tuple[float, ...]  # each of the first few names' own share of the total


def kpi_movements(kpi_report: Optional[KPIReport], df: Optional[pd.DataFrame], date_column: Optional[str]) -> list[Movement]:
    """Month-on-month movement of every verified KPI that has a date column to compare over, biggest change first."""
    if kpi_report is None or df is None or not date_column or date_column not in df.columns:
        return []
    found: list[Movement] = []
    for kpi in kpi_report.all_kpis:
        if not kpi.verified or kpi.expression is None:
            continue
        baseline = period_baseline(kpi.expression, df, date_column)
        if baseline is None or baseline.change_pct is None or not math.isfinite(baseline.change_pct):
            continue
        found.append(Movement(kpi.name, baseline.current, baseline.previous, baseline.change_pct, baseline.text))
    return sorted(found, key=lambda m: -abs(m.change_pct))


def concentration(kpi_report: Optional[KPIReport], df: Optional[pd.DataFrame], profile: DatasetProfile) -> Optional[Concentration]:
    """What the top 20% of the main dimension's values bring of the first plain total KPI (a SUM with no filters)."""
    if kpi_report is None or df is None:
        return None
    dimension = main_dimension(profile, df)
    if not dimension:
        return None
    for kpi in kpi_report.all_kpis:
        expr = kpi.expression
        if not (kpi.verified and isinstance(expr, Measure) and expr.op is Op.SUM and not expr.filters and not expr.last_by and expr.column in df.columns):
            continue
        values = pd.to_numeric(df[expr.column], errors="coerce")
        if (values.dropna() < 0).any():
            continue  # a share of a total that includes negatives is not a share
        grouped = values.groupby(df[dimension]).sum().sort_values(ascending=False)
        grouped = grouped[grouped.index.notna()]
        total = float(grouped.sum())
        if len(grouped) < MIN_GROUPS or total <= 0:
            continue
        top_count = max(1, math.ceil(len(grouped) * TOP_SHARE_OF_GROUPS))
        top = grouped.iloc[:top_count]
        return Concentration(
            kpi_name=kpi.name,
            column=expr.column,
            dimension=dimension,
            groups=int(len(grouped)),
            top_count=top_count,
            share=float(top.sum() / total),
            total=total,
            top_names=tuple(str(n) for n in top.index[:3]),
            top_shares=tuple(float(v / total) for v in top.iloc[:3]),
        )
    return None
