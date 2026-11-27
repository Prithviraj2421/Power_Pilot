"""The real values behind a recommended chart.

A widget says "measure by dimension". This computes it from the cleaned data, and only the way that makes sense for the measure (rule 13):

* additive (an amount, a quantity): the sum;
* non-additive (a price, a rate, a score): the average, never a sum;
* semi-additive (a stock level or a balance): the latest value in each group, which needs a date;
* an identifier, or a column that is not a number (a patient id, a customer name): counted, as "how many different", never added or averaged.

The result carries which aggregate was used and how many rows went in, so a chart can say what it shows. Nothing here is a placeholder: when a series
cannot be computed the answer is a status and a reason, never invented points.
"""

from __future__ import annotations

from typing import Any, Optional

import pandas as pd

from app.common.date_parse import parse_dates_robust
from app.common.enums import PhysicalType
from app.intelligence.kpi.additivity import Additivity, is_calendar_date
from app.intelligence.kpi.column_resolver import ColumnResolver
from app.intelligence.kpi.value_kind import is_money_column
from app.models.dashboard_models import WidgetConfig
from app.models.dataset_profile import DatasetProfile

MAX_GROUPS = 8
MAX_MONTHS = 24
_CHARTS = ("bar", "line", "pie", "horizontal_bar", "waterfall")


def grouped_values(usable: pd.DataFrame, distinct: bool, klass: Optional[Additivity]) -> tuple[str, str, pd.Series]:
    """``(aggregate, verb, value per key)`` for a frame with ``key`` and ``value`` columns, the one way a measure is aggregated (rule 13).

    ``distinct`` (an identifier, or a column that is not a number) counts different values; otherwise the additivity class decides: sum, average, or the latest
    value per key (which needs a ``when`` column).
    """
    if distinct:
        return "distinct", "Number of different", usable.groupby("key")["value"].nunique()
    if klass is Additivity.ADDITIVE:
        return "sum", "Sum", usable.groupby("key")["value"].sum()
    if klass is Additivity.NON_ADDITIVE:
        return "mean", "Average", usable.groupby("key")["value"].mean()
    ordered = usable.sort_values("when", kind="stable")
    return "last", "Latest", ordered.groupby("key")["value"].last()


def _kind(widget: WidgetConfig) -> str:
    return (widget.chart_type or widget.widget_type or "").lower().replace("_chart", "")


def _status(widget: WidgetConfig, status: str, reason: str, **extra: Any) -> dict[str, Any]:
    return {"status": status, "reason": reason, "widget_id": widget.widget_id, "title": widget.title, **extra}


def build_series(widget: WidgetConfig, profile: DatasetProfile, df: pd.DataFrame, max_groups: int = MAX_GROUPS) -> dict[str, Any]:
    """The chart's points computed from ``df`` (the cleaned data), or a status and a reason."""
    kind = _kind(widget)
    if kind not in _CHARTS and widget.widget_type.upper() not in {"BAR_CHART", "LINE_CHART", "PIE_CHART"}:
        return _status(widget, "unsupported", "This kind of widget is not drawn as a series.")

    metric, dimension = widget.metric_column, widget.dimension_column
    if not metric or not dimension:
        return _status(widget, "unavailable", "The chart needs both a measure and a dimension, and one could not be found in this data.")
    missing = [c for c in (metric, dimension) if c not in df.columns]
    if missing:
        return _status(widget, "unavailable", f"The column '{missing[0]}' is not in the cleaned data.")

    by_name = {c.name: c for c in profile.columns}
    info = getattr(by_name.get(metric), "additivity", None)
    distinct = info is None or info.klass is Additivity.IDENTIFIER

    values = df[metric] if distinct else pd.to_numeric(df[metric], errors="coerce")
    group_is_date = by_name[dimension].physical_type in (PhysicalType.DATE, PhysicalType.DATETIME) and is_calendar_date(df[dimension])
    dates: Optional[pd.Series] = None
    if group_is_date:
        dates = parse_dates_robust(df[dimension])
        keys = dates.dt.to_period("M").astype(str)
        grain = "month"
    else:
        keys = df[dimension].astype("string")
        grain = "category"

    frame = pd.DataFrame({"key": keys, "value": values})
    if group_is_date and dates is not None:
        frame["when"] = dates
    elif not distinct and info.klass is Additivity.SEMI_ADDITIVE:
        date_column = ColumnResolver(profile).date()
        if date_column is None or date_column not in df.columns or not is_calendar_date(df[date_column]):
            return _status(widget, "refused", f"'{metric}' is a level over time (a stock or a balance), and adding it up would be wrong. Taking its latest value needs a date column, and this data has none.", aggregate="last")
        frame["when"] = parse_dates_robust(df[date_column])

    usable = frame.dropna(subset=["key", "value"])
    if "when" in usable:
        usable = usable.dropna(subset=["when"])
    if usable.empty:
        return _status(widget, "unavailable", "No row has both a value for the measure and a value for the dimension.", rows_used=0, rows_total=int(len(df)))

    aggregate, verb, grouped = grouped_values(usable, distinct, None if info is None else info.klass)
    counts = usable.groupby("key")["value"].size()

    if grain == "month":
        ordered_keys = sorted(grouped.index)
        shown_keys = ordered_keys[-MAX_MONTHS:]
    else:
        shown_keys = list(grouped.sort_values(ascending=False, kind="stable").index[:max_groups])
    points = [{"label": str(key), "value": float(grouped[key]), "rows": int(counts[key])} for key in shown_keys]

    return {
        "status": "ok",
        "widget_id": widget.widget_id,
        "title": widget.title,
        "chart_type": kind or "bar",
        "metric": metric,
        "dimension": dimension,
        "aggregate": aggregate,
        # how the values are written: a count of different things, money (sum, average or latest of an amount), or a plain number
        "value_kind": "count" if distinct else ("money" if is_money_column([e.to_dict() for e in info.evidence]) else "number"),
        "aggregate_text": f"{verb} {metric} by {dimension}" if distinct else f"{verb} of {metric} by {dimension}" + (" (by month)" if grain == "month" else ""),
        "grain": grain,
        "points": points,
        "rows_used": int(len(usable)),
        "rows_total": int(len(df)),
        "groups_total": int(len(grouped)),
        "groups_shown": len(points),
    }
