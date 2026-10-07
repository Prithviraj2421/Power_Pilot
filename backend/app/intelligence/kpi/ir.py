"""A small intermediate representation for KPIs.

A KPI used to be a template string such as ``SUM('{tbl}'[Sales_Amount])``, so nothing
could check that the columns existed, or that the formula meant what the KPI name said.
Plugins now build these nodes from columns that really exist in the dataset, and two
independent compilers consume them: one writes DAX for Power BI, the other computes
the value on the cleaned DataFrame. A KPI is only emitted when both agree it is sound.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import Optional, Union

Scalar = Union[str, int, float, bool]


class Op(StrEnum):
    SUM = "sum"
    COUNT = "count"  # non-blank values of a column, or rows when no column is given
    DISTINCT_COUNT = "distinct_count"
    AVERAGE = "average"
    MIN = "min"
    MAX = "max"
    RATIO = "ratio"


class Compare(StrEnum):
    EQ = "=="
    NE = "!="
    GT = ">"
    GE = ">="
    LT = "<"
    LE = "<="
    IN = "in"


class DatePart(StrEnum):
    """A calendar part of a date column, compared with a whole number (``YEAR(...) = 2024``)."""

    YEAR = "year"
    QUARTER = "quarter"
    MONTH = "month"


_NEEDS_COLUMN = {Op.SUM, Op.DISTINCT_COUNT, Op.AVERAGE, Op.MIN, Op.MAX}
_LAST_VALUE_OPS = {Op.SUM, Op.AVERAGE, Op.MIN, Op.MAX}


@dataclass(frozen=True)
class Filter:
    """
    Restrict a measure to rows where ``column <compare> value`` (a tuple for ``IN``).

    With ``part`` the comparison is on that part of a date column instead:
    ``Filter("Order Date", Compare.EQ, 2024, DatePart.YEAR)`` is ``YEAR('t'[Order Date]) = 2024``.
    """

    column: str
    compare: Compare
    value: Union[Scalar, tuple[Scalar, ...]]
    part: Optional[DatePart] = None

    def __post_init__(self) -> None:
        if (self.compare is Compare.IN) != isinstance(self.value, tuple):
            raise ValueError("an IN filter takes a tuple of values; every other comparison takes one value")
        if self.part is not None:
            values = self.value if isinstance(self.value, tuple) else (self.value,)
            if any(isinstance(v, (bool, str)) or int(v) != v for v in values):
                raise ValueError(f"a {self.part.value} filter compares with whole numbers")


@dataclass(frozen=True)
class Measure:
    """
    One aggregation of one column, optionally filtered and/or grouped.

    ``last_by`` (a date column) makes it a *last value over time*: after the filters, only the rows on the latest
    date that has a value for ``column`` are aggregated. That is how a stock or a balance is totalled: across items,
    but never across time. Only numeric aggregates take it.

    ``filters`` are ANDed. For convenience a single ``Filter`` (or ``None``) is accepted and
    normalised to a tuple, so ``Measure(Op.SUM, "amount", Filter(...))`` still reads naturally.
    """

    op: Op
    column: Optional[str] = None
    filters: tuple[Filter, ...] = ()
    group: Optional[str] = None
    last_by: Optional[str] = None

    def __post_init__(self) -> None:
        if self.filters is None:
            object.__setattr__(self, "filters", ())
        elif isinstance(self.filters, Filter):
            object.__setattr__(self, "filters", (self.filters,))
        else:
            object.__setattr__(self, "filters", tuple(self.filters))
        if not all(isinstance(f, Filter) for f in self.filters):
            raise ValueError("filters must be Filter objects")
        if self.op is Op.RATIO:
            raise ValueError("a Measure aggregates a column; use Ratio to divide two expressions")
        if self.op in _NEEDS_COLUMN and not self.column:
            raise ValueError(f"{self.op.value} needs a column")
        if self.last_by is not None and self.op not in _LAST_VALUE_OPS:
            raise ValueError("a last value over time needs sum, average, min or max")


@dataclass(frozen=True)
class Ratio:
    """``numerator / denominator * scale``. BLANK when the denominator is zero or blank."""

    numerator: "Expr"
    denominator: "Expr"
    scale: float = 1.0

    @property
    def op(self) -> Op:
        return Op.RATIO


@dataclass(frozen=True)
class Difference:
    """``minuend - subtrahend``, e.g. revenue less expenses."""

    minuend: "Expr"
    subtrahend: "Expr"


Expr = Union[Measure, Ratio, Difference]


def columns_of(expr: Expr) -> tuple[str, ...]:
    """Every dataset column an expression reads, in first-use order, without repeats."""
    found: list[str] = []

    def walk(node: Expr) -> None:
        if isinstance(node, Measure):
            for name in (node.column, *(f.column for f in node.filters), node.group, node.last_by):
                if name and name not in found:
                    found.append(name)
        elif isinstance(node, Ratio):
            walk(node.numerator)
            walk(node.denominator)
        else:
            walk(node.minuend)
            walk(node.subtrahend)

    walk(expr)
    return tuple(found)


def total(column: str) -> Measure:
    return Measure(Op.SUM, column)


def average(column: str) -> Measure:
    return Measure(Op.AVERAGE, column)


def distinct(column: str) -> Measure:
    return Measure(Op.DISTINCT_COUNT, column)


def latest_total(column: str, date_column: str) -> Measure:
    """Sum across items on the latest date that has a value (a stock, a balance, a headcount)."""
    return Measure(Op.SUM, column, last_by=date_column)
