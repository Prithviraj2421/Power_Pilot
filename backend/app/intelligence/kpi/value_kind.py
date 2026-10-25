"""How a KPI's value is written: money, percent, count or a plain number. Decided from the KPI's expression and the additivity evidence, never from text."""

from __future__ import annotations

from app.intelligence.kpi.ir import Expr, Op, Ratio
from app.intelligence.kpi.transform import measures_of

_MONEY_WORDS = {"sales", "sale", "revenue", "amount", "amt", "cost", "price", "profit", "salary", "wage", "spend", "income", "expense", "expenses", "fee", "fees", "charge", "charges", "tax", "freight", "turnover"}
_MONEY_ENTITIES = {"revenue", "cost", "profit"}


def value_kind(expr: Expr, trace_additivity: tuple[dict, ...]) -> str:
    """money | percent | count | number: how the value should be written."""
    if isinstance(expr, Ratio):
        return "percent" if expr.scale == 100 else "number"
    measures = measures_of(expr)
    if all(m.op in (Op.DISTINCT_COUNT, Op.COUNT) for m in measures):
        return "count"
    info = {a["column"]: a for a in trace_additivity}
    columns = [m.column for m in measures if m.column]
    for column in columns:
        if not is_money_column(info.get(column, {}).get("evidence", [])):
            return "number"
    return "money" if columns else "number"


def is_money_column(evidence: list[dict]) -> bool:
    """Whether a column's additivity evidence says it holds money: detected as revenue, cost or profit, or named like it."""
    return any(
        (e["kind"] == "entity" and str(e["params"].get("entity")) in _MONEY_ENTITIES)
        or (e["kind"] in ("name_additive", "name_non_additive") and _MONEY_WORDS & set(e["params"].get("words", ())))
        for e in evidence
    )
