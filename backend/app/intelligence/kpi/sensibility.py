"""The second gate: is this the RIGHT thing to calculate? (``verify`` already proved it is calculated correctly.)

* SUM over a per-item value (price, rate, score) or an identifier is refused, and the sensible alternative is proposed
  (average / count of different values) with the reason recorded.
* SUM over a level over time (stock, balance) is rewritten to its last value on the latest date.
* A true share (part of the same whole) must land between 0 and 100%. Other percentages outside that range, a negative
  revenue or quantity total, and a result that equals the row count are FLAGGED, not refused: a loss-making expense
  ratio, a month of refunds and a count column are all real.

Refusals need the column class to be firm (``additivity_min_confidence``); a shakier verdict only adds a warning, so a
wrong guess cannot silently delete a good KPI.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Mapping, Optional

import pandas as pd

from app.core.config import get_settings
from app.intelligence.kpi.additivity import Additivity, AdditivityInfo
from app.intelligence.kpi.ir import Expr, Measure, Op, Ratio
from app.intelligence.kpi.reasons import Reason, reason, render
from app.intelligence.kpi.transform import measures_of, replace_measure

_QUANTITY_WORDS = {"sales", "sale", "revenue", "quantity", "qty", "units", "orders", "turnover", "income"}
_QUANTITY_ENTITIES = {"revenue", "quantity"}
_MIN_ROWS_FOR_COUNT_CHECK = 10


@dataclass(frozen=True)
class Sensibility:
    sensible: bool = True
    problems: tuple[Reason, ...] = ()  # why it is not sensible
    warnings: tuple[Reason, ...] = ()  # flagged, kept
    proposal: Optional[Expr] = None  # the sensible alternative, when there is one
    proposal_why: Optional[Reason] = None


def _class_label(info: AdditivityInfo) -> str:
    return render(f"class.{info.klass.value}", {})


def _is_quantity_like(info: AdditivityInfo) -> bool:
    for item in info.evidence:
        if item.kind == "entity" and str(item.params.get("entity")) in _QUANTITY_ENTITIES:
            return True
        if item.kind == "name_additive" and _QUANTITY_WORDS & set(item.params.get("words", ())):
            return True
    return False


def _is_share(expr: Ratio) -> bool:
    """A part of a whole: the same column on top and bottom, the top narrower (more filters) than the bottom."""
    top, bottom = expr.numerator, expr.denominator
    if not (isinstance(top, Measure) and isinstance(bottom, Measure)):
        return False
    return (
        top.column == bottom.column
        and top.op == bottom.op
        and bool(set(bottom.filters) < set(top.filters))
    )


def check(
    expr: Expr,
    df: pd.DataFrame,
    additivity: Mapping[str, AdditivityInfo],
    *,
    date_column: Optional[str] = None,
    value: Optional[float] = None,
) -> Sensibility:
    floor = get_settings().additivity_min_confidence
    problems: list[Reason] = []
    warnings: list[Reason] = []
    proposal: Optional[Expr] = None
    proposal_why: Optional[Reason] = None
    top_level = isinstance(expr, Measure)
    rewritten = expr

    for measure in measures_of(expr):
        info = additivity.get(measure.column) if measure.column else None
        if measure.op is not Op.SUM or info is None:
            continue
        firm = info.confidence >= floor
        if info.klass in (Additivity.NON_ADDITIVE, Additivity.IDENTIFIER):
            if not firm:
                warnings.append(reason("sensible.unsure_class", column=measure.column, klass=_class_label(info), confidence=info.confidence))
                continue
            code = "sensible.sum_identifier" if info.klass is Additivity.IDENTIFIER else "sensible.sum_non_additive"
            problem = reason(code, column=measure.column, why=info.reason if info.klass is Additivity.IDENTIFIER else _class_label(info))
            problems.append(problem)
            if top_level and proposal is None:
                instead = Op.DISTINCT_COUNT if info.klass is Additivity.IDENTIFIER else Op.AVERAGE
                proposal = replace(measure, op=instead)
                proposal_why = problem
        elif info.klass is Additivity.SEMI_ADDITIVE and firm and date_column and measure.last_by is None and date_column != measure.column:
            problems.append(reason("sensible.last_value", column=measure.column, date=date_column))
            rewritten = replace_measure(rewritten, measure, replace(measure, last_by=date_column))
            proposal, proposal_why = rewritten, problems[-1]

    if isinstance(expr, Ratio) and value is not None and _is_share(expr) and not 0 <= value <= expr.scale + 1e-9:
        # a share of its own whole lies between 0 and 100% (0 and `scale` in the units the ratio is written in)
        shown = f"{value:g}%" if expr.scale == 100 else f"{value:g}"
        problems.append(reason("sensible.share_range", value=shown))

    if value is not None:
        if isinstance(expr, Measure) and expr.op is Op.SUM and value < 0 and expr.column:
            info = additivity.get(expr.column)
            if info is not None and info.klass is Additivity.ADDITIVE and _is_quantity_like(info):
                warnings.append(reason("sensible.negative_total", column=expr.column, value=f"{value:,.2f}"))
        if (
            isinstance(expr, Measure)
            and expr.op in (Op.SUM, Op.DISTINCT_COUNT)
            and len(df) >= _MIN_ROWS_FOR_COUNT_CHECK
            and value == len(df)
            and not expr.filters
        ):
            warnings.append(reason("sensible.equals_row_count", value=f"{value:,.0f}"))

    return Sensibility(not problems, tuple(problems), tuple(warnings), proposal, proposal_why)
