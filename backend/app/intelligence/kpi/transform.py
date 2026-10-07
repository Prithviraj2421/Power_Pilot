"""Small, pure rewrites of KPI expressions: swap a column, add filters, replace a measure."""

from __future__ import annotations

from dataclasses import replace
from typing import Callable, Iterable

from app.intelligence.kpi.ir import Difference, Expr, Filter, Measure, Ratio


def map_measures(expr: Expr, fn: Callable[[Measure], Measure]) -> Expr:
    """The same expression with ``fn`` applied to every measure in it."""
    if isinstance(expr, Measure):
        return fn(expr)
    if isinstance(expr, Ratio):
        return replace(expr, numerator=map_measures(expr.numerator, fn), denominator=map_measures(expr.denominator, fn))
    return Difference(map_measures(expr.minuend, fn), map_measures(expr.subtrahend, fn))


def measures_of(expr: Expr) -> list[Measure]:
    """Every measure in an expression, numerator side first."""
    found: list[Measure] = []
    map_measures(expr, lambda m: (found.append(m), m)[1])
    return found


def substitute_column(expr: Expr, old: str, new: str) -> Expr:
    """Read ``new`` wherever a measure aggregated ``old`` (filters and groupings are left alone)."""
    return map_measures(expr, lambda m: replace(m, column=new) if m.column == old else m)


def restrict(expr: Expr, filters: Iterable[Filter]) -> Expr:
    """The expression evaluated only on rows that also pass ``filters`` (every measure gets them)."""
    extra = tuple(filters)

    def add(measure: Measure) -> Measure:
        merged = measure.filters + tuple(f for f in extra if f not in measure.filters)
        return replace(measure, filters=merged)

    return map_measures(expr, add)


def replace_measure(expr: Expr, target: Measure, new: Measure) -> Expr:
    """Replace every occurrence of ``target`` (compared by value) with ``new``."""
    return map_measures(expr, lambda m: new if m == target else m)
