from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Mapping, Optional

import pandas as pd

from app.common.powerbi_names import dax_references
from app.intelligence.kpi.compilers import DaxCompiler, PandasCompiler
from app.intelligence.kpi.compilers.pandas_compiler import as_dates
from app.intelligence.kpi.additivity import AdditivityInfo
from app.intelligence.kpi.ir import Compare, Difference, Expr, Measure, Op, Ratio, columns_of
from app.intelligence.kpi.reasons import Reason
from app.intelligence.kpi.sensibility import check as check_sensible

_NUMERIC_OPS = {Op.SUM, Op.AVERAGE, Op.MIN, Op.MAX}
_ORDERED = {Compare.GT, Compare.GE, Compare.LT, Compare.LE}
# Share of a column's values that must be numbers before it may be summed or averaged. The
# rest are treated as blank, exactly as the exported Power Query script treats them.
MIN_NUMERIC_SHARE = 0.9
_COUNTROWS_TABLE = re.compile(r"COUNTROWS\('((?:[^']|'')+)'\)")


@dataclass(frozen=True)
class Verification:
    verified: bool
    note: str
    value: Optional[float] = None
    dax: Optional[str] = None
    # The second gate, only run when the caller passes ``additivity`` (the KPI engine does; the reverse engine does not).
    # ``verified`` still means "calculated correctly"; ``sensible`` means "worth calculating this way".
    sensible: bool = True
    problems: tuple[Reason, ...] = ()
    warnings: tuple[Reason, ...] = ()
    proposal: Optional[Expr] = None
    proposal_why: Optional[Reason] = None


def _measures(expr: Expr) -> list[Measure]:
    if isinstance(expr, Measure):
        return [expr]
    if isinstance(expr, Ratio):
        return _measures(expr.numerator) + _measures(expr.denominator)
    return _measures(expr.minuend) + _measures(expr.subtrahend)


def _numeric_problem(df: pd.DataFrame, column: str, what: str) -> Optional[str]:
    series = df[column]
    if pd.api.types.is_bool_dtype(series) or pd.api.types.is_datetime64_any_dtype(series):
        return f"column '{column}' is {series.dtype}, which cannot be {what}"
    present = int(series.notna().sum())
    if present == 0:
        return f"column '{column}' has no values"
    share = pd.to_numeric(series, errors="coerce").notna().sum() / present
    if share < MIN_NUMERIC_SHARE:
        return f"only {share:.0%} of '{column}' values are numbers, so it cannot be {what}"
    return None


def _date_problem(df: pd.DataFrame, column: str) -> Optional[str]:
    """A date-part filter needs real dates: DAX raises an error on text it cannot read as a date."""
    series = df[column]
    if pd.api.types.is_bool_dtype(series) or pd.api.types.is_numeric_dtype(series):
        return f"column '{column}' is {series.dtype}, not a date, so it has no year, quarter or month"
    present = series.notna()
    if not present.any():
        return f"column '{column}' has no values"
    if pd.api.types.is_datetime64_any_dtype(series):
        return None
    unreadable = int((present & as_dates(series).isna()).sum())
    if unreadable:
        return f"{unreadable} value(s) in '{column}' cannot be read as dates, which makes the year/month filter fail in DAX"
    return None


def _first_dtype_problem(expr: Expr, df: pd.DataFrame) -> Optional[str]:
    for measure in _measures(expr):
        if measure.op in _NUMERIC_OPS:
            problem = _numeric_problem(df, measure.column, "aggregated numerically")
            if problem:
                return problem
        if measure.last_by:
            problem = _date_problem(df, measure.last_by)
            if problem:
                return problem
        for flt in measure.filters:
            if flt.part is not None:
                problem = _date_problem(df, flt.column)
                if problem:
                    return problem
            elif flt.compare in _ORDERED:
                problem = _numeric_problem(df, flt.column, "compared with < or >")
                if problem:
                    return problem
            if flt.compare in _ORDERED | {Compare.NE} and df[flt.column].isna().any():
                # DAX gives BLANK its own comparison rules here, so pandas cannot vouch for the result.
                return f"filter column '{flt.column}' has blank values, which {flt.compare.value} treats differently in DAX"
    return None


def _blank_cells(expr: Expr, df: pd.DataFrame) -> list[str]:
    notes = []
    text_dates = sorted(
        {
            column
            for m in _measures(expr)
            for column in (*(f.column for f in m.filters if f.part is not None), *([m.last_by] if m.last_by else []))
            if not pd.api.types.is_datetime64_any_dtype(df[column])
        }
    )
    for column in text_dates:
        notes.append(f"'{column}' holds dates as text; DAX reads them with Power BI's own date parsing, so check the result there")
    for measure in _measures(expr):
        if measure.op in _NUMERIC_OPS:
            series = df[measure.column]
            dropped = int(series.notna().sum() - pd.to_numeric(series, errors="coerce").notna().sum())
            if dropped:
                notes.append(f"{dropped} non-numeric value(s) in '{measure.column}' count as blank")
    return notes


# What a KPI's note calls the table its number was computed on, by basis.
BASIS_TEXT = {"analysed": "analysed dataset", "cleaned": "cleaned dataset", "source": "raw table"}


def basis_text(basis: str) -> str:
    return BASIS_TEXT.get(basis, "analysed dataset")


def verify(
    expr: Expr,
    df: pd.DataFrame,
    table: str,
    basis: str = "cleaned dataset",
    additivity: Optional[Mapping[str, AdditivityInfo]] = None,
    date_column: Optional[str] = None,
) -> Verification:
    """
    The gate every KPI passes before it can be exported or shown.

    A KPI is verified only if (a) every column it reads exists with a type its operation
    accepts, (b) the DAX and the expression refer to exactly the same table and columns,
    and (c) computing it on the dataset yields a finite number. ``basis`` only words the note
    ("the cleaned dataset", "the raw table").

    With ``additivity`` (each numeric column's class) a second gate runs after correctness: ``Verification.sensible``
    is False when the calculation makes no sense (SUM of a price, of an id, a share above 100%), with the reasons and,
    where there is one, the sensible alternative in ``proposal``. Without it the gate is skipped.
    """
    missing = [c for c in columns_of(expr) if c not in df.columns]
    if missing:
        return Verification(False, f"column(s) not in the dataset: {', '.join(repr(c) for c in missing)}")

    if any(m.group for m in _measures(expr)):
        return Verification(False, "a KPI must be a single value, not one value per group")

    problem = _first_dtype_problem(expr, df)
    if problem:
        return Verification(False, problem)

    try:
        dax = DaxCompiler(table).compile(expr)
    except ValueError as exc:
        return Verification(False, f"could not compile to DAX: {exc}")

    refs = dax_references(dax)
    tables = {t for t, _ in refs} | {t.replace("''", "'") for t in _COUNTROWS_TABLE.findall(dax)}
    if tables != {table} or {c for _, c in refs} != set(columns_of(expr)):
        return Verification(False, "the generated DAX does not match the KPI's columns", dax=dax)

    try:
        value = PandasCompiler().evaluate(expr, df)
    except Exception as exc:  # any failure to compute means the KPI cannot be vouched for
        return Verification(False, f"could not be computed: {exc}", dax=dax)

    if value is None:
        return Verification(False, "result is BLANK (a zero or blank denominator, or no matching rows)", dax=dax)
    if not math.isfinite(value):
        return Verification(False, f"result is not a finite number ({value})", dax=dax)

    note = "; ".join([f"computed on {len(df):,} rows of the {basis}", *_blank_cells(expr, df)])
    if additivity is None:
        return Verification(True, note, value=value, dax=dax)
    verdict = check_sensible(expr, df, additivity, date_column=date_column, value=value)
    return Verification(
        True, note, value=value, dax=dax,
        sensible=verdict.sensible, problems=verdict.problems, warnings=verdict.warnings,
        proposal=verdict.proposal, proposal_why=verdict.proposal_why,
    )
