"""The interactive dashboard: slicers, KPI tiles, charts and callouts, all computed on the person's own (analysed) table.

A person picks a date range and values of up to a few category columns; every KPI, chart and callout is then recomputed on exactly the rows that pass.
Nothing is drawn from anything but those rows (rules 2, 13, 16):

* a KPI is the verified KPI's own expression evaluated on the filtered rows (the same compiler that verified it);
* a measure is aggregated the one way its additivity class allows: summed (an amount), averaged (a price, a rate), its latest value (a stock) or counted
  as "how many different" (an identifier), see ``series.grouped_values``;
* a chart that cannot be drawn honestly (no date, too few groups, too few rows) is left out, with the reason, instead of drawn with invented points;
* a callout is a sentence assembled from computed numbers; the numbers travel as values so the page formats them like every other number.

``build_view`` returns everything one render needs: the catalog (what can be filtered and picked), what was applied, and the content.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Mapping, Optional

import numpy as np
import pandas as pd

from app.common.date_parse import parse_dates_robust
from app.common.enums import PhysicalType, SemanticType
from app.intelligence.dashboard.series import grouped_values
from app.intelligence.kpi.additivity import Additivity, is_calendar_date, name_says_identifier
from app.intelligence.kpi.baseline import period_baseline
from app.intelligence.kpi.column_resolver import ColumnResolver
from app.intelligence.kpi.compilers import PandasCompiler
from app.intelligence.kpi.ir import columns_of
from app.intelligence.kpi.value_kind import is_money_column
from app.models.dataset_profile import DatasetProfile

MAX_SLICERS = 5
MAX_SLICER_VALUES = 30
MAX_DIMENSION_OPTIONS = 8
MAX_DIMENSION_GROUPS = 500
MAX_MEASURE_OPTIONS = 8
MAX_FILTER_VALUES = 50
TOP_N = 10
MAX_KPI_TILES = 6
MAX_MONTHS = 24
BINS = 12
SCATTER_POINTS = 400
STACK_SERIES = 5
MIN_WEEKDAY_DAYS = 28
_COMPLETE_SHARE = 0.9  # a month counts as complete once the data reaches this share of its days (as in kpi/baseline.py)
_NUMERIC = (PhysicalType.INTEGER, PhysicalType.FLOAT, PhysicalType.DECIMAL)
_TEXTUAL = (PhysicalType.CATEGORICAL, PhysicalType.TEXT)
_COUNTED_ENTITIES = (SemanticType.CUSTOMER, SemanticType.PRODUCT, SemanticType.EMPLOYEE)
_WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


class StudioError(ValueError):
    """A request the dashboard cannot honour (an unknown column, a bad date). The message is safe to show."""


def _num(value: Any) -> Optional[float]:
    """A JSON-safe number: NaN and infinity become None (JSON has neither)."""
    if value is None:
        return None
    number = float(value)
    return number if math.isfinite(number) else None


def _parts(*items: Any) -> list[dict[str, Any]]:
    """A sentence as text pieces and numbers, so the page formats the numbers like every other number: ``"East leads with ", (78652.4, "money")``."""
    out: list[dict[str, Any]] = []
    for item in items:
        if isinstance(item, str):
            out.append({"text": item})
        else:
            value, kind = item
            out.append({"value": _num(value), "kind": kind})
    return out


# --- filters ---------------------------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Filters:
    date_from: Optional[pd.Timestamp] = None
    date_to: Optional[pd.Timestamp] = None
    categories: Mapping[str, tuple[str, ...]] = field(default_factory=dict)

    @property
    def active(self) -> bool:
        return self.date_from is not None or self.date_to is not None or any(self.categories.values())

    @classmethod
    def parse(cls, payload: Optional[Mapping[str, Any]], date_column: Optional[str], slicer_columns: set[str]) -> "Filters":
        payload = payload or {}
        date_from = date_to = None
        window = payload.get("date")
        if window and (window.get("from") or window.get("to")):
            if date_column is None:
                raise StudioError("This data has no date column to filter by.")
            try:
                date_from = pd.Timestamp(window["from"]) if window.get("from") else None
                date_to = pd.Timestamp(window["to"]) if window.get("to") else None
            except (ValueError, TypeError) as exc:
                raise StudioError("The dates must look like 2024-03-31.") from exc
            if date_from is not None and date_to is not None and date_from > date_to:
                raise StudioError("The start date is after the end date.")
        categories: dict[str, tuple[str, ...]] = {}
        for column, values in (payload.get("categories") or {}).items():
            if column not in slicer_columns:
                raise StudioError(f"'{column}' is not a column this dashboard can filter by.")
            if not isinstance(values, (list, tuple)) or len(values) > MAX_FILTER_VALUES:
                raise StudioError(f"Choose at most {MAX_FILTER_VALUES} values of '{column}'.")
            if values:
                categories[column] = tuple(str(v) for v in values)
        return cls(date_from, date_to, categories)

    def to_dict(self) -> dict[str, Any]:
        return {
            "date": {"from": None if self.date_from is None else f"{self.date_from:%Y-%m-%d}", "to": None if self.date_to is None else f"{self.date_to:%Y-%m-%d}"}
            if (self.date_from is not None or self.date_to is not None)
            else None,
            "categories": {k: list(v) for k, v in self.categories.items()},
            "active": self.active,
        }


def _apply_categories(frame: pd.DataFrame, filters: Filters) -> pd.DataFrame:
    keep = pd.Series(True, index=frame.index)
    for column, values in filters.categories.items():
        keep &= frame[column].astype("string").isin(values)
    return frame[keep]


def _apply_dates(frame: pd.DataFrame, dates: Optional[pd.Series], start: Optional[pd.Timestamp], end: Optional[pd.Timestamp]) -> pd.DataFrame:
    if dates is None or (start is None and end is None):
        return frame
    stamps = dates.loc[frame.index]
    keep = stamps.notna()
    if start is not None:
        keep &= stamps >= start
    if end is not None:
        keep &= stamps < end + pd.Timedelta(days=1)  # the end date is included, whatever time of day a row has
    return frame[keep]


# --- what the data offers --------------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class MeasureOption:
    column: str
    label: str
    aggregate: str  # sum | mean | last | distinct
    verb: str
    klass: Optional[Additivity]
    distinct: bool
    value_kind: str  # money | number | count

    def to_dict(self, default: bool) -> dict[str, Any]:
        return {"column": self.column, "label": self.label, "aggregate": self.aggregate, "text": f"{self.verb} {'' if self.distinct else 'of '}{self.column}", "value_kind": self.value_kind, "default": default}


def _measure_options(profile: DatasetProfile, df: pd.DataFrame, date_column: Optional[str], kpi_columns: list[str]) -> list[MeasureOption]:
    options: list[MeasureOption] = []
    for column in profile.columns:
        if column.name not in df.columns:
            continue
        info = column.additivity
        klass = None if info is None else info.klass
        # an identifier, or a customer / product / employee column the detector recognised: counted as "how many different", never added
        counted = klass is Additivity.IDENTIFIER or column.identifier or (column.physical_type in _TEXTUAL and column.semantic_type in _COUNTED_ENTITIES)
        if counted:
            distinct_count = df[column.name].nunique(dropna=True)
            if distinct_count >= 2:
                options.append(MeasureOption(column.name, f"Different {column.name}", "distinct", "Number of different", None, True, "count"))
            continue
        if column.physical_type not in _NUMERIC or klass is None:
            continue
        if klass is Additivity.SEMI_ADDITIVE and date_column is None:
            continue  # a level over time needs a date to take its latest value
        aggregate, verb = {Additivity.ADDITIVE: ("sum", "Sum"), Additivity.NON_ADDITIVE: ("mean", "Average"), Additivity.SEMI_ADDITIVE: ("last", "Latest")}[klass]
        kind = "money" if is_money_column([e.to_dict() for e in info.evidence]) else "number"
        options.append(MeasureOption(column.name, f"{verb} {column.name}", aggregate, verb, klass, False, kind))

    def rank(option: MeasureOption) -> tuple[int, int, int]:
        entity = next((c.semantic_type for c in profile.columns if c.name == option.column), None)
        used = option.column in kpi_columns
        return (0 if entity == SemanticType.REVENUE else 1, 0 if used else 1, 0 if option.aggregate == "sum" else 1)

    ranked = sorted(options, key=rank)
    # keep the identifier counts down to two so they do not crowd out the numbers
    kept, distinct_seen = [], 0
    for option in ranked:
        if option.distinct:
            distinct_seen += 1
            if distinct_seen > 2:
                continue
        kept.append(option)
    return kept[:MAX_MEASURE_OPTIONS]


@dataclass(frozen=True)
class _Dimension:
    column: str
    distinct: int
    balance: float  # 0-1: how evenly the rows spread over the values (1 = evenly; a column that is 95% one value is near 0)
    rank: tuple[int, float, int]  # smaller is a better slicer / default breakdown


def _balance(series: pd.Series) -> float:
    shares = series.dropna().value_counts(normalize=True).to_numpy()
    if len(shares) < 2:
        return 0.0
    return float(-(shares * np.log(shares)).sum() / np.log(len(shares)))


def _dimension_candidates(profile: DatasetProfile, df: pd.DataFrame, file_order: bool = False) -> list[_Dimension]:
    """Descriptive columns worth splitting by, best first.

    A good slicer has a handful of values (3-12) spread fairly evenly and an entity the detector recognised (a region, a product); a flag that is 95% one value
    or a list of 400 names is not. Nothing here knows a column name: only how its values are spread.
    """
    out = []
    for position, column in enumerate(profile.columns):
        # an identifier by its name ("Product ID", "invoice_no") is a key, not something to filter by, even when the detector did not flag it
        if column.physical_type not in _TEXTUAL or column.identifier or name_says_identifier(column.name) or column.name not in df.columns:
            continue
        series = df[column.name]
        distinct = int(series.nunique(dropna=True))
        fill = float(series.notna().mean()) if len(series) else 0.0
        if distinct < 2 or fill < 0.5:
            continue
        balance = _balance(series)
        bonus = 0.1 if column.semantic_type in (SemanticType.REGION, SemanticType.PRODUCT, SemanticType.CUSTOMER) else 0.0
        # evenly spread values score higher, and fewer choices beat more: a menu of 4 is easier to use than a menu of 12
        score = 0.7 * balance + bonus - distinct / 60
        out.append(_Dimension(column.name, distinct, balance, (0 if 3 <= distinct <= 12 else 1, -score, position)))
    return out if file_order else sorted(out, key=lambda d: d.rank)


def _slicer_columns(candidates: list[_Dimension]) -> list[str]:
    return [d.column for d in candidates if d.distinct <= MAX_SLICER_VALUES][:MAX_SLICERS]


# --- aggregation helpers ---------------------------------------------------------------------------------------------------------


@dataclass
class _Context:
    frame: pd.DataFrame  # the filtered rows
    full: pd.DataFrame  # the rows before any filter
    profile: DatasetProfile
    dates: Optional[pd.Series]  # parsed dates, aligned with the full frame
    date_column: Optional[str]
    measure: MeasureOption
    dimension: Optional[str]
    other_dimensions: list[str]
    relationship_report: Any = None

    @property
    def rows_total(self) -> int:
        return int(len(self.full))

    def values(self, frame: Optional[pd.DataFrame] = None) -> pd.Series:
        frame = self.frame if frame is None else frame
        column = frame[self.measure.column]
        return column if self.measure.distinct else pd.to_numeric(column, errors="coerce")

    def months(self, frame: Optional[pd.DataFrame] = None) -> pd.Series:
        frame = self.frame if frame is None else frame
        assert self.dates is not None
        return self.dates.loc[frame.index].dt.to_period("M")

    def keyed(self, keys: pd.Series, frame: Optional[pd.DataFrame] = None) -> pd.DataFrame:
        """key / value (/ when) rows for the measure, with rows that lack either dropped."""
        frame = self.frame if frame is None else frame
        data = pd.DataFrame({"key": keys, "value": self.values(frame)})
        if self.measure.aggregate == "last" and self.dates is not None:
            data["when"] = self.dates.loc[frame.index]
        data = data.dropna(subset=["key", "value"] + (["when"] if "when" in data else []))
        return data

    def grouped(self, keys: pd.Series, frame: Optional[pd.DataFrame] = None) -> tuple[pd.Series, pd.Series]:
        data = self.keyed(keys, frame)
        if data.empty:
            return pd.Series(dtype=float), pd.Series(dtype=int)
        _, _, grouped = grouped_values(data, self.measure.distinct, self.measure.klass)
        return grouped, data.groupby("key")["value"].size()

    def provenance(self, text: str, rows_used: int, why: str) -> dict[str, Any]:
        return {"measure": self.measure.column, "aggregate": self.measure.aggregate, "text": text, "rows_used": rows_used, "rows_total": self.rows_total, "why": why}

    @property
    def additive(self) -> bool:
        return self.measure.aggregate == "sum"


def _left_out(chart_id: str, title: str, reason: str) -> dict[str, Any]:
    return {"id": chart_id, "type": "note", "title": title, "status": "unavailable", "reason": reason}


# --- charts ----------------------------------------------------------------------------------------------------------------------


def _is_partial(dates: pd.Series, period: pd.Period) -> bool:
    last = dates.max()
    return bool(last.to_period("M") == period and last.day / period.days_in_month < _COMPLETE_SHARE)


def _chart_trend(ctx: _Context) -> dict[str, Any]:
    title = "Over time"
    if ctx.dates is None:
        return _left_out("trend", title, "This data has no date column, so there is no trend to draw.")
    grouped, counts = ctx.grouped(ctx.months().astype("string"))
    if len(grouped) < 2:
        return _left_out("trend", title, "Fewer than two months of data are left after the filters, so there is no trend to draw.")
    keys = sorted(grouped.index)[-MAX_MONTHS:]
    points = [{"label": str(k), "value": _num(grouped[k]), "rows": int(counts[k])} for k in keys]
    last_period = pd.Period(keys[-1], "M")
    dates_here = ctx.dates.loc[ctx.frame.index].dropna()
    mean = _num(np.mean([p["value"] for p in points if p["value"] is not None])) if ctx.measure.aggregate != "distinct" else None
    return {
        "id": "trend", "type": "line", "title": title, "status": "ok", "value_kind": ctx.measure.value_kind,
        "points": points, "partial_last": bool(len(dates_here) and _is_partial(dates_here, last_period)), "reference": mean,
        "provenance": ctx.provenance(f"{ctx.measure.verb} {'' if ctx.measure.distinct else 'of '}{ctx.measure.column} by month", int(counts.sum()),
                                     f"A trend needs a date: {ctx.date_column} spans {len(grouped)} months here."),
    }


def _group_chart(ctx: _Context, chart_id: str, dimension: str, kind: str, title: str, why: str) -> dict[str, Any]:
    grouped, counts = ctx.grouped(ctx.frame[dimension].astype("string"))
    if grouped.empty:
        return _left_out(chart_id, title, f"No row has both a value for {ctx.measure.column} and a value for {dimension}.")
    ordered = grouped.sort_values(ascending=False, kind="stable")
    shown = ordered.index[:TOP_N]
    total = float(grouped.sum()) if ctx.additive else None
    points = [
        {"label": str(k), "value": _num(grouped[k]), "rows": int(counts[k]), "share": _num(grouped[k] / total * 100) if total else None}
        for k in shown
    ]
    return {
        "id": chart_id, "type": kind, "title": title, "status": "ok", "dimension": dimension, "value_kind": ctx.measure.value_kind, "points": points,
        "groups_total": int(len(grouped)), "groups_shown": len(points), "total": _num(total),
        "provenance": ctx.provenance(f"{ctx.measure.verb} {'' if ctx.measure.distinct else 'of '}{ctx.measure.column} by {dimension}", int(counts.sum()), why),
    }


def _chart_by_dimension(ctx: _Context) -> dict[str, Any]:
    if ctx.dimension is None:
        return _left_out("by_dimension", "By group", "No descriptive column with a handful of values was found to split the numbers by.")
    return _group_chart(ctx, "by_dimension", ctx.dimension, "bar", f"By {ctx.dimension}", f"{ctx.dimension} has {ctx.frame[ctx.dimension].nunique()} different values here: the biggest are shown.")


def _chart_share(ctx: _Context) -> dict[str, Any]:
    title = "Share of the total"
    if not ctx.additive:
        return _left_out("share", title, f"{ctx.measure.column} is not a total (it is {'an average' if ctx.measure.aggregate == 'mean' else 'a level or a count'}), so parts of a whole would be misleading.")
    for dimension in [d for d in [ctx.dimension, *ctx.other_dimensions] if d]:
        if 2 <= ctx.frame[dimension].nunique(dropna=True) <= 6:
            chart = _group_chart(ctx, "share", dimension, "donut", f"Share by {dimension}", f"{dimension} has few enough values ({ctx.frame[dimension].nunique()}) for parts of a whole.")
            if chart["status"] == "ok":
                return chart
    return _left_out("share", title, "No column has between two and six values here, which is what a share chart needs.")


def _chart_second_dimension(ctx: _Context) -> dict[str, Any]:
    title = "Another way to split it"
    for dimension in ctx.other_dimensions:
        if dimension != ctx.dimension and ctx.frame[dimension].nunique(dropna=True) >= 2:
            return _group_chart(ctx, "second_dimension", dimension, "bar", f"By {dimension}", f"A second view: {dimension} has {ctx.frame[dimension].nunique()} different values here.")
    return _left_out("second_dimension", title, "There is no second descriptive column to split by.")


def _chart_stacked(ctx: _Context) -> dict[str, Any]:
    title = "Groups over time"
    if ctx.dates is None or ctx.dimension is None:
        return _left_out("stacked", title, "A chart of groups over time needs a date and a descriptive column.")
    if not ctx.additive:
        return _left_out("stacked", title, f"Stacking only makes sense for a total, and {ctx.measure.column} is not one.")
    data = ctx.keyed(ctx.frame[ctx.dimension].astype("string"))
    if data.empty:
        return _left_out("stacked", title, "No rows are left to draw.")
    data["month"] = ctx.months().loc[data.index].astype("string")
    months = sorted(data["month"].dropna().unique())[-MAX_MONTHS:]
    if len(months) < 2:
        return _left_out("stacked", title, "Fewer than two months of data are left after the filters.")
    data = data[data["month"].isin(months)]
    top = data.groupby("key")["value"].sum().sort_values(ascending=False, kind="stable").index[:STACK_SERIES]
    table = data.assign(group=np.where(data["key"].isin(top), data["key"], "Other")).groupby(["month", "group"])["value"].sum().unstack(fill_value=0.0)
    names = [g for g in top if g in table.columns] + (["Other"] if "Other" in table.columns else [])
    return {
        "id": "stacked", "type": "stacked", "title": f"{ctx.dimension} over time", "status": "ok", "dimension": ctx.dimension, "value_kind": ctx.measure.value_kind, "months": months,
        "series": [{"name": str(name), "values": [_num(table.loc[m, name]) if m in table.index else 0.0 for m in months]} for name in names],
        "provenance": ctx.provenance(f"Sum of {ctx.measure.column} by month and {ctx.dimension}", int(len(data)), f"The {len(names)} biggest {ctx.dimension} values by month; the rest are one 'Other' series."),
    }


def _chart_weekday(ctx: _Context) -> dict[str, Any]:
    title = "Which day of the week"
    if ctx.dates is None:
        return _left_out("weekday", title, "This data has no date column.")
    if ctx.measure.aggregate == "last":
        return _left_out("weekday", title, f"{ctx.measure.column} is a level over time; a weekday average of it would mean nothing.")
    data = ctx.keyed(ctx.dates.loc[ctx.frame.index].dt.normalize())
    days = int(data["key"].nunique()) if not data.empty else 0
    if days < MIN_WEEKDAY_DAYS:
        return _left_out("weekday", title, f"A weekday pattern needs about {MIN_WEEKDAY_DAYS} days of data; {days} are left after the filters.")
    if ctx.measure.aggregate == "mean":
        # a price or rate: the average over the rows of that weekday
        per = data.assign(weekday=data["key"].dt.dayofweek).groupby("weekday")["value"].mean()
        text, note = f"Average {ctx.measure.column} by weekday", "an average of the rows of each weekday"
    else:
        daily = data.groupby("key")["value"].agg("nunique" if ctx.measure.distinct else "sum")
        per = daily.groupby(daily.index.dayofweek).mean()
        text, note = f"Average per day of {ctx.measure.column}, by weekday", "the average over the days of each weekday, so a weekday with more days is not favoured"
    points = [{"label": _WEEKDAYS[int(d)], "value": _num(per[d])} for d in per.index]
    return {"id": "weekday", "type": "bar", "title": title, "status": "ok", "value_kind": ctx.measure.value_kind, "points": points, "provenance": ctx.provenance(text, int(len(data)), f"{days} days of data: {note}.")}


def _chart_distribution(ctx: _Context) -> dict[str, Any]:
    title = "How the values are spread"
    if ctx.measure.distinct:
        return _left_out("distribution", title, f"{ctx.measure.column} is a count of different things, which has no spread to show.")
    values = ctx.values().dropna()
    if values.nunique() < 3:
        return _left_out("distribution", title, f"{ctx.measure.column} has fewer than three different values here.")
    low, high = np.percentile(values, [1, 99])
    if low == high:
        low, high = float(values.min()), float(values.max())
    inside = values[(values >= low) & (values <= high)]
    counts, edges = np.histogram(inside, bins=BINS, range=(low, high))
    return {
        "id": "distribution", "type": "histogram", "title": title, "status": "ok", "value_kind": ctx.measure.value_kind,
        "bins": [{"from": _num(edges[i]), "to": _num(edges[i + 1]), "count": int(counts[i])} for i in range(len(counts))],
        "outside": int(len(values) - len(inside)),
        "provenance": ctx.provenance(f"Rows by value of {ctx.measure.column} (one row, one value)", int(len(values)),
                                     "The middle 98% of the values are binned; the few extreme ones on either side are counted, not drawn."),
    }


def _chart_scatter(ctx: _Context) -> dict[str, Any]:
    title = "Two columns together"
    report = ctx.relationship_report
    numeric = {c.name for c in ctx.profile.columns if c.physical_type in _NUMERIC and not c.identifier and c.name in ctx.frame.columns}
    pair = next(((r.source_column, r.target_column) for r in getattr(report, "correlations", ()) if r.source_column in numeric and r.target_column in numeric), None)
    if pair is None:
        return _left_out("scatter", title, "No pair of numeric columns passed the statistical checks for moving together, so none is drawn.")
    x, y = pair
    data = ctx.frame[[x, y]].apply(pd.to_numeric, errors="coerce").dropna()
    if len(data) < 10:
        return _left_out("scatter", title, f"Only {len(data)} rows have both {x} and {y} after the filters.")
    step = max(1, len(data) // SCATTER_POINTS)
    sample = data.iloc[::step]
    r = _num(data[x].corr(data[y]))
    return {
        "id": "scatter", "type": "scatter", "title": f"{y} against {x}", "status": "ok", "x": x, "y": y, "r": r,
        "points": [{"x": _num(a), "y": _num(b)} for a, b in zip(sample[x], sample[y])], "points_total": int(len(data)),
        "provenance": {"measure": y, "aggregate": "rows", "text": f"Each dot is one row ({len(sample):,} of {len(data):,} shown)", "rows_used": int(len(data)), "rows_total": ctx.rows_total,
                       "why": "This pair passed the checks for moving together across the whole dataset; r is computed on the rows left after the filters."},
    }


def _chart_table(ctx: _Context) -> dict[str, Any]:
    title = "Top groups"
    if ctx.dimension is None:
        return _left_out("table", title, "No descriptive column to list groups of.")
    grouped, counts = ctx.grouped(ctx.frame[ctx.dimension].astype("string"))
    if grouped.empty:
        return _left_out("table", title, "No rows are left to list.")
    ordered = grouped.sort_values(ascending=False, kind="stable").index[:TOP_N]
    total = float(grouped.sum()) if ctx.additive else None
    rows = [{"label": str(k), "value": _num(grouped[k]), "share": _num(grouped[k] / total * 100) if total else None, "rows": int(counts[k])} for k in ordered]
    return {
        "id": "table", "type": "table", "title": f"Top {ctx.dimension}", "status": "ok", "dimension": ctx.dimension, "value_kind": ctx.measure.value_kind, "rows": rows,
        "provenance": ctx.provenance(f"{ctx.measure.verb} {'' if ctx.measure.distinct else 'of '}{ctx.measure.column} by {ctx.dimension}", int(counts.sum()), "The same numbers as the bars, exactly, for reading them off."),
    }


# --- callouts --------------------------------------------------------------------------------------------------------------------


def _callouts(ctx: _Context, charts: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    m, kind = ctx.measure, ctx.measure.value_kind
    by = charts.get("by_dimension", {})
    # "the biggest of the groups" needs at least two groups: a filter that leaves one makes these sentences meaningless
    if by.get("status") == "ok" and by["points"] and by.get("groups_total", 0) >= 2:
        lead = by["points"][0]
        if ctx.additive and lead["share"] is not None:
            out.append({"id": "leader", "title": "Biggest contributor", "parts": _parts(f"{lead['label']} brings ", (lead["value"], kind), " of ", f"{m.column}, ", (lead["share"], "percent"), f" of the total, the most of any {by['dimension']}.")})
        elif not ctx.additive and not m.distinct and len(by["points"]) > 1:
            overall = _num(ctx.values().mean()) if m.aggregate == "mean" else None
            tail = ("; across all rows it is ", (overall, kind)) if overall is not None else ()
            out.append({"id": "leader", "title": "Highest", "parts": _parts(f"{lead['label']} has the highest {m.verb.lower()} {m.column}: ", (lead["value"], kind), *tail, ".")})
        if ctx.additive and by["groups_total"] >= 5:
            grouped, _ = ctx.grouped(ctx.frame[by["dimension"]].astype("string"))
            if not grouped.empty and grouped.sum() > 0:
                ordered = grouped.sort_values(ascending=False, kind="stable")
                top_n = max(1, math.ceil(len(ordered) * 0.2))
                share = float(ordered.iloc[:top_n].sum() / ordered.sum() * 100)
                lead_in = f"The biggest of {len(ordered)} {by['dimension']} values brings " if top_n == 1 else f"The top {top_n} of {len(ordered)} {by['dimension']} values bring "
                out.append({"id": "concentration", "title": "Concentration", "parts": _parts(lead_in, (share, "percent"), f" of {m.column}.")})
        if ctx.additive and by.get("dimension"):
            rows_by = ctx.frame[by["dimension"]].astype("string").value_counts()
            grouped, _ = ctx.grouped(ctx.frame[by["dimension"]].astype("string"))
            if len(grouped) >= 3 and grouped.sum() > 0 and rows_by.sum() > 0:
                gap = ((grouped / grouped.sum() * 100) - (rows_by.reindex(grouped.index).fillna(0) / rows_by.sum() * 100)).dropna()
                name = gap.abs().idxmax() if len(gap) else None
                if name is not None and abs(gap[name]) >= 5:
                    share_value = float(grouped[name] / grouped.sum() * 100)
                    share_rows = float(rows_by[name] / rows_by.sum() * 100)
                    out.append({"id": "gap", "title": "Worth a look", "parts": _parts(f"{name} is ", (share_rows, "percent"), f" of the rows but ", (share_value, "percent"), f" of {m.column}.")})
    trend = charts.get("trend", {})
    if trend.get("status") == "ok":
        points = trend["points"]
        complete = points[:-1] if trend["partial_last"] else points
        if len(complete) >= 2 and complete[-2]["value"]:
            last, before = complete[-1], complete[-2]
            change = (last["value"] - before["value"]) / abs(before["value"]) * 100
            out.append({"id": "latest", "title": "Latest complete month", "parts": _parts(f"{last['label']} is ", (abs(change), "percent"), f" {'up' if change >= 0 else 'down'} on {before['label']} (", (last["value"], kind), " against ", (before["value"], kind), ").")})
        if m.aggregate != "last" and len(complete) >= 3:
            best = max(complete, key=lambda p: p["value"])
            worst = min(complete, key=lambda p: p["value"])
            if best["label"] != worst["label"]:
                out.append({"id": "extremes", "title": "Best and weakest month", "parts": _parts(f"Strongest month {best['label']} (", (best["value"], kind), f"), weakest {worst['label']} (", (worst["value"], kind), ").")})
    week = charts.get("weekday", {})
    if week.get("status") == "ok" and len(week["points"]) >= 5:
        best = max(week["points"], key=lambda p: p["value"])
        out.append({"id": "weekday", "title": "Day of the week", "parts": _parts(f"{best['label']} is the strongest day: ", (best["value"], kind), " on average.")})
    return out


# --- KPI tiles -------------------------------------------------------------------------------------------------------------------


def _compare(expr: Any, ctx: _Context, filters: Filters, evaluator: PandasCompiler) -> Optional[dict[str, Any]]:
    if ctx.dates is None or ctx.date_column is None:
        return None
    here = ctx.frame
    if filters.date_from is not None or filters.date_to is not None:
        dates = ctx.dates.loc[_apply_categories(ctx.full, filters).index].dropna()
        if dates.empty:
            return None
        start = filters.date_from if filters.date_from is not None else dates.min()
        end = filters.date_to if filters.date_to is not None else dates.max()
        days = (end - start).days + 1
        prev_end = start - pd.Timedelta(days=1)
        prev_start = prev_end - pd.Timedelta(days=days - 1)
        before = _apply_dates(_apply_categories(ctx.full, filters), ctx.dates, prev_start, prev_end)
        if before.empty:
            return None
        current, previous = evaluator.evaluate(expr, here), evaluator.evaluate(expr, before)
        label = f"vs the {days} days before"
    else:
        base = period_baseline(expr, here, ctx.date_column)
        if base is None:
            return None
        current, previous = base.current, base.previous
        label = base.text.split(":")[0]
    if current is None or previous is None:
        return None
    change = (current - previous) / abs(previous) * 100 if previous != 0 else None
    return {"label": label, "current": _num(current), "previous": _num(previous), "change_pct": _num(change)}


def _kpi_tiles(kpis: list[Any], ctx: _Context, filters: Filters) -> list[dict[str, Any]]:
    evaluator = PandasCompiler()
    tiles = []
    months = ctx.months().astype("string") if ctx.dates is not None and len(ctx.frame) else None
    for kpi in kpis[:MAX_KPI_TILES]:
        expr = getattr(kpi, "expression", None)
        if expr is None:
            continue
        try:
            value = evaluator.evaluate(expr, ctx.frame) if len(ctx.frame) else None
        except Exception:
            value = None
        spark: list[dict[str, Any]] = []
        if months is not None:
            keys = sorted(months.dropna().unique())[-MAX_MONTHS:]
            in_view = ctx.dates.loc[ctx.frame.index].dropna() if ctx.dates is not None else None
            # a month the data does not cover fully would draw a false collapse at the end of the line, so the line stops at the last complete month
            if keys and in_view is not None and len(in_view) and _is_partial(in_view, pd.Period(keys[-1], "M")):
                keys = keys[:-1]
            for key in keys:
                try:
                    point = evaluator.evaluate(expr, ctx.frame[months == key])
                except Exception:
                    point = None
                spark.append({"label": str(key), "value": _num(point)})
        try:
            compare = _compare(expr, ctx, filters, evaluator) if len(ctx.frame) else None
        except Exception:
            compare = None
        tiles.append({"name": kpi.name, "question": getattr(kpi, "question", ""), "value": _num(value), "value_kind": getattr(kpi, "value_kind", "") or "number",
                      "compare": compare, "spark": spark if len([s for s in spark if s["value"] is not None]) >= 2 else [], "formula": kpi.formula})
    return tiles


# --- entry points ----------------------------------------------------------------------------------------------------------------


def build_view(
    profile: DatasetProfile,
    df: pd.DataFrame,
    kpi_report: Any,
    relationship_report: Any = None,
    payload: Optional[Mapping[str, Any]] = None,
) -> dict[str, Any]:
    """The whole dashboard for one set of filters. ``payload``: ``{"filters": {...}, "measure": column, "dimension": column}``."""
    payload = payload or {}
    resolver = ColumnResolver(profile)
    date_column = resolver.date()
    dates: Optional[pd.Series] = None
    if date_column is not None and date_column in df.columns and is_calendar_date(df[date_column]):
        dates = parse_dates_robust(df[date_column])
        if dates.notna().sum() == 0:
            dates = None
    if dates is None:
        date_column = None

    kpis = [k for k in getattr(kpi_report, "all_kpis", ()) if getattr(k, "expression", None) is not None]
    kpi_columns = [c for k in kpis for c in columns_of(k.expression)]
    options = _measure_options(profile, df, date_column, kpi_columns)
    candidates = _dimension_candidates(profile, df)
    slicers = _slicer_columns(candidates)
    dimension_options = [d.column for d in candidates if d.distinct <= MAX_DIMENSION_GROUPS][:MAX_DIMENSION_OPTIONS]

    # any column the page can show (a slicer, or a breakdown a bar was clicked in) can be filtered by
    filters = Filters.parse(payload.get("filters"), date_column, set(slicers) | set(dimension_options))
    chosen_measure = payload.get("measure")
    if chosen_measure is not None and chosen_measure not in [o.column for o in options]:
        raise StudioError(f"'{chosen_measure}' is not a measure this dashboard can use.")
    chosen_dimension = payload.get("dimension")
    if chosen_dimension is not None and chosen_dimension not in dimension_options:
        raise StudioError(f"'{chosen_dimension}' is not a column this dashboard can split by.")

    measure = next((o for o in options if o.column == chosen_measure), options[0] if options else None)
    dimension = chosen_dimension or (dimension_options[0] if dimension_options else None)

    full = df
    frame = _apply_dates(_apply_categories(full, filters), dates, filters.date_from, filters.date_to)

    catalog = {
        "date": None if dates is None else {"column": date_column, "min": f"{dates.min():%Y-%m-%d}", "max": f"{dates.max():%Y-%m-%d}"},
        "slicers": [
            {"column": c, "values": [{"value": str(v), "rows": int(n)} for v, n in df[c].astype("string").value_counts().head(MAX_SLICER_VALUES).items()], "distinct": int(df[c].nunique(dropna=True))}
            for c in slicers
        ],
        "measures": [o.to_dict(default=(measure is not None and o.column == measure.column)) for o in options],
        "dimensions": [{"column": c, "default": c == dimension} for c in dimension_options],
    }
    in_range = None if dates is None else dates.loc[frame.index].dropna()
    summary = {
        "rows_total": int(len(full)), "rows_used": int(len(frame)),
        "date_from": None if in_range is None or in_range.empty else f"{in_range.min():%Y-%m-%d}",
        "date_to": None if in_range is None or in_range.empty else f"{in_range.max():%Y-%m-%d}",
    }
    applied = {**filters.to_dict(), "measure": None if measure is None else measure.column, "dimension": dimension}

    base = _Context(frame=frame, full=full, profile=profile, dates=dates, date_column=date_column, measure=measure, dimension=dimension,  # type: ignore[arg-type]
                    other_dimensions=[c for c in slicers + dimension_options if c != dimension], relationship_report=relationship_report)
    if len(frame) == 0:
        return {"catalog": catalog, "applied": applied, "summary": summary, "kpis": _kpi_tiles(kpis, base, filters), "charts": [], "callouts": [],
                "empty": "No rows pass these filters. Clear a filter to see data again."}
    if measure is None:
        return {"catalog": catalog, "applied": applied, "summary": summary, "kpis": _kpi_tiles(kpis, base, filters), "charts": [], "callouts": [],
                "empty": "This data has no number that can be charted."}

    builders = (_chart_trend, _chart_by_dimension, _chart_share, _chart_second_dimension, _chart_stacked, _chart_weekday, _chart_distribution, _chart_scatter, _chart_table)
    charts = [build(base) for build in builders]
    by_id = {c["id"]: c for c in charts}
    return {"catalog": catalog, "applied": applied, "summary": summary, "kpis": _kpi_tiles(kpis, base, filters), "charts": charts, "callouts": _callouts(base, by_id)}
