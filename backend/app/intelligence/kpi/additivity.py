"""How a numeric column may be aggregated: added up, or only averaged, or counted, or last-valued over time.

Every numeric column is classified ONCE per analysis, with a reason, a confidence and ALL the evidence that went into
the decision (the explanation card is built from it, so nothing is made up afterwards):

* ``ADDITIVE``       sales, amount, quantity, profit, cost: SUM is meaningful.
* ``NON_ADDITIVE``   unit price, rate, %, discount %, rating, age, score: AVERAGE / MIN / MAX, never SUM.
* ``SEMI_ADDITIVE``  stock on hand, balance, headcount: SUM across items, but over time take the LAST value.
* ``IDENTIFIER``     ids, phone, pincode, invoice no.: COUNT / DISTINCTCOUNT only.

The decision is a weighted vote. A column nobody can say anything about stays ``ADDITIVE`` at low confidence, which the
sensibility gate never rejects on (``additivity_min_confidence``), so a wrong guess cannot silently delete a good KPI.
"""

from __future__ import annotations

import itertools
import re
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any, Optional

import numpy as np
import pandas as pd

from app.common.enums import PhysicalType, SemanticType
from app.common.keyword_match import matched_keywords, split_camel_case
from app.models.column_profile import ColumnProfile
from app.models.dataset_profile import DatasetProfile
from app.models.detected_entity import DetectedEntity

_NUMERIC = {PhysicalType.INTEGER, PhysicalType.FLOAT, PhysicalType.DECIMAL}
_DATES = {PhysicalType.DATE, PhysicalType.DATETIME}
_TEXTUAL = {PhysicalType.CATEGORICAL, PhysicalType.TEXT}

_ADDITIVE_TOKENS = (
    "sales", "sale", "amount", "amt", "revenue", "turnover", "income", "quantity", "qty", "units", "profit", "cost",
    "expense", "expenses", "spend", "fee", "fees", "charge", "charges", "tax", "freight", "salary", "wage", "orders",
    "clicks", "impressions", "conversions", "leads", "total", "sum",
)
_NON_ADDITIVE_TOKENS = (
    "price", "rate", "ratio", "pct", "percent", "percentage", "discount", "rating", "score", "age", "temp",
    "temperature", "margin", "avg", "average", "mean", "probability", "tenure", "stay", "los", "bmi",
    "humidity", "pressure", "ctr", "cpc", "cpm",
    # a point on a calendar or clock is a position, not an amount
    "year", "yr", "month", "mnth", "quarter", "season", "week", "weekday", "day", "hour", "hr", "dow",
    # a physical size of one thing: the sum of the heights of everyone is not a height. Weight, length, distance and area are left
    # out on purpose: the total weight shipped, kilometres driven or floor area sold is a real total in some domains.
    "height", "width", "depth", "radius", "perimeter", "diameter", "speed",
    # an ordinal or a label that happens to be stored as a number
    "education", "grade", "rank", "class", "status",
)
# "number of units" is a count that adds up; it also vetoes the "few whole numbers, so probably a code" rule below.
_COUNT_WORDS = ("num", "number", "count", "counts", "nbr")
_SEMI_ADDITIVE_TOKENS = ("stock", "inventory", "balance", "headcount", "on_hand", "onhand", "closing", "opening")
_IDENTIFIER_TOKENS = ("id", "key", "code", "zip", "postal", "pin", "pincode", "phone", "mobile", "contact", "invoice", "sku", "serial", "index", "ref")
# "no" / "number" name an identifier only next to one of these ("invoice_no"); alone they may be a count ("number_of_units").
_NUMBERED_THINGS = ("invoice", "order", "bill", "receipt", "account", "ticket", "roll", "employee", "customer", "student", "phone", "flat", "house", "patient", "member", "policy", "claim", "case", "encounter")
_NUMBER_WORDS = ("no", "number", "num", "nbr")
# "total price" / "extended price" is a line total, not a per-item price.
_TOTAL_WORDS = ("total", "extended", "net", "gross", "line")
_PER_ITEM_WORDS = ("unit", "per", "each", "avg", "average")

# Evidence weights. The entity detector gives any positive number a weak 'revenue' reading, so its vote is small.
W_NAME, W_STRONG, W_VALUE, W_WEAK, W_ENTITY = 3.0, 3.0, 2.5, 1.0, 0.5
DEFAULT_ADDITIVE_CONFIDENCE = 0.4
MAX_CODES = 12  # at most this many different whole numbers reads as a code, not an amount


class Additivity(StrEnum):
    ADDITIVE = "additive"
    NON_ADDITIVE = "non_additive"
    SEMI_ADDITIVE = "semi_additive"
    IDENTIFIER = "identifier"


# When two classes tie, the one that refuses to SUM wins.
_SAFETY_ORDER = (Additivity.IDENTIFIER, Additivity.NON_ADDITIVE, Additivity.SEMI_ADDITIVE, Additivity.ADDITIVE)


@dataclass(frozen=True)
class Evidence:
    """One thing that pointed at a class. ``kind`` + ``params`` are structured so the card can word them in any language."""

    kind: str
    klass: Additivity
    weight: float
    params: dict[str, Any] = field(default_factory=dict)
    text: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {"kind": self.kind, "class": self.klass.value, "weight": self.weight, "params": self.params, "text": self.text}


@dataclass(frozen=True)
class AdditivityInfo:
    column: str
    klass: Additivity
    reason: str
    confidence: float
    evidence: tuple[Evidence, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "column": self.column,
            "class": self.klass.value,
            "reason": self.reason,
            "confidence": round(self.confidence, 3),
            "evidence": [e.to_dict() for e in self.evidence],
        }


def _tokens_in(name: str, tokens: tuple[str, ...]) -> list[str]:
    return sorted(matched_keywords(split_camel_case(name), tokens))


def _numbers(series: pd.Series) -> pd.Series:
    return pd.to_numeric(series, errors="coerce").dropna()


_YEAR = re.compile(r"\d{4}|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2}\b")


def is_calendar_date(series: pd.Series) -> bool:
    """A column that really is a point on a calendar: dates, or text that carries a year ("2024-03-31", "31/03/24").

    "may", "Q1" and "Monday" are positions in a cycle, not a time axis: the schema analysis may still type them as dates, but
    "the latest" of them is meaningless, and Power BI would order the text alphabetically.
    """
    if pd.api.types.is_datetime64_any_dtype(series):
        return True
    present = series.dropna().astype(str).head(500)
    return len(present) > 0 and bool(present.str.contains(_YEAR).mean() >= 0.9)


def name_says_identifier(name: str) -> bool:
    """Whether a column's NAME says it is a label (id, key, code, pincode, phone, invoice no.), by whole words, CamelCase split.

    For the layers that run before the additivity class is known (data quality). "paid_amount" and "width" are not identifiers:
    ``id`` is matched as a word, never as letters inside another word.
    """
    return any(item.klass is Additivity.IDENTIFIER for item in _name_evidence(name))


def _has_additive_name(name: str) -> bool:
    """A word in the name that says "an amount": then a handful of whole numbers is a small quantity, not a code."""
    return bool(_tokens_in(name, _ADDITIVE_TOKENS) or _tokens_in(name, _COUNT_WORDS) or _tokens_in(name, _SEMI_ADDITIVE_TOKENS))


def _name_evidence(name: str) -> list[Evidence]:
    found: list[Evidence] = []
    total_words = _tokens_in(name, _TOTAL_WORDS)
    per_item = _tokens_in(name, _PER_ITEM_WORDS)

    non_additive = _tokens_in(name, _NON_ADDITIVE_TOKENS)
    if "price" in non_additive and total_words:
        non_additive.remove("price")  # "total price": a line total
        found.append(Evidence("line_total_name", Additivity.ADDITIVE, W_NAME, {"words": total_words}, f"'{name}' reads as a line total, not a per-item price"))
    if non_additive or per_item:
        words = non_additive or per_item
        found.append(Evidence("name_non_additive", Additivity.NON_ADDITIVE, W_NAME, {"words": words}, f"the name says {', '.join(repr(w) for w in words)}: a rate, price or score"))
    additive = _tokens_in(name, _ADDITIVE_TOKENS)
    # "cost_per_unit" is a per-item cost: the per-item word outvotes "cost".
    if additive and not (per_item and not total_words and any(w in ("cost", "fee", "fees", "charge", "charges", "tax", "salary", "wage") for w in additive)):
        found.append(Evidence("name_additive", Additivity.ADDITIVE, W_NAME if not per_item else W_WEAK, {"words": additive}, f"the name says {', '.join(repr(w) for w in additive)}: a quantity that can be added up"))
    elif additive:
        found.append(Evidence("name_additive", Additivity.ADDITIVE, W_WEAK, {"words": additive}, f"the name contains {additive[0]!r}, but with a per-item word"))
    semi = _tokens_in(name, _SEMI_ADDITIVE_TOKENS)
    if semi:
        found.append(Evidence("name_semi_additive", Additivity.SEMI_ADDITIVE, W_NAME, {"words": semi}, f"the name says {', '.join(repr(w) for w in semi)}: a level at a point in time"))
    identifier = _tokens_in(name, _IDENTIFIER_TOKENS)
    if _tokens_in(name, _NUMBER_WORDS) and _tokens_in(name, _NUMBERED_THINGS):
        identifier += _tokens_in(name, _NUMBER_WORDS)
    counts = _tokens_in(name, _COUNT_WORDS)
    if counts and not identifier:
        found.append(Evidence("name_count", Additivity.ADDITIVE, W_WEAK, {"words": counts}, f"the name says {', '.join(repr(w) for w in counts)}: a count"))
    if identifier:
        found.append(Evidence("name_identifier", Additivity.IDENTIFIER, W_NAME, {"words": sorted(set(identifier))}, f"the name says {', '.join(repr(w) for w in sorted(set(identifier)))}: a label, not a quantity"))
    return found


def _value_evidence(column: ColumnProfile, series: pd.Series, rows: int) -> list[Evidence]:
    found: list[Evidence] = []
    numbers = _numbers(series)
    if numbers.empty:
        return found
    low, high = float(numbers.min()), float(numbers.max())
    integral = bool((numbers == numbers.round()).all())
    name_hint_percent = bool(_tokens_in(column.name, ("pct", "percent", "percentage", "rate", "discount", "ratio", "margin", "share")))

    if low >= 0 and high <= 1 and not (integral and set(numbers.unique()) <= {0.0, 1.0}):
        found.append(Evidence("range_fraction", Additivity.NON_ADDITIVE, W_VALUE, {"min": low, "max": high}, f"every value is between {low:g} and {high:g}, like a fraction or a percentage"))
    elif low >= 0 and high <= 100 and name_hint_percent:
        found.append(Evidence("range_percent", Additivity.NON_ADDITIVE, W_VALUE, {"min": low, "max": high}, f"every value is between {low:g} and {high:g} and the name suggests a percentage"))

    few = numbers.nunique()
    if (
        integral and column.physical_type is PhysicalType.INTEGER and rows >= 30 and few <= MAX_CODES and low >= -3
        and not _has_additive_name(column.name)
    ):
        found.append(Evidence("few_codes", Additivity.NON_ADDITIVE, W_VALUE, {"distinct": int(few)}, f"only {int(few)} different whole numbers, like a coded category"))
    if column.identifier:
        found.append(Evidence("flagged_identifier", Additivity.IDENTIFIER, W_STRONG, {}, "the schema analysis marked it as an identifier"))
    elif integral and len(numbers) >= 5:
        unique_share = numbers.nunique() / len(numbers)
        if unique_share >= 0.98 and rows >= 10 and column.physical_type is PhysicalType.INTEGER:
            found.append(Evidence("unique_values", Additivity.IDENTIFIER, W_VALUE, {"unique_share": round(unique_share, 3)}, "almost every value is different, like a row number or an id"))
        digits = numbers.abs().astype("int64").astype(str).str.len()
        if digits.nunique() == 1 and int(digits.iloc[0]) >= 5 and low > 0:
            found.append(Evidence("fixed_digits", Additivity.IDENTIFIER, W_VALUE, {"digits": int(digits.iloc[0])}, f"every value has exactly {int(digits.iloc[0])} digits, like a postal code or a phone number"))
    return found


def _item_key(profile: DatasetProfile, entities: list[DetectedEntity]) -> Optional[str]:
    """A column that names the item a row is about (product first), for the 'same price on every row of an item' test."""
    by_entity = {e.column_name: e.entity_type for e in entities}
    textual = [c for c in profile.columns if c.physical_type in _TEXTUAL or c.identifier]
    for column in textual:
        if by_entity.get(column.name, column.semantic_type) == SemanticType.PRODUCT:
            return column.name
    return None


def _repeats_per_item(df: pd.DataFrame, column: str, key: str) -> Optional[tuple[float, int]]:
    frame = df[[key, column]].copy()
    frame[column] = pd.to_numeric(frame[column], errors="coerce")
    frame = frame.dropna()
    sizes = frame.groupby(key)[column].transform("size")
    frame = frame[sizes >= 2]
    if frame[key].nunique() < 5:
        return None
    constant = frame.groupby(key)[column].nunique() == 1
    return float(constant.mean()), int(len(constant))


def _unit_times_count(df: pd.DataFrame, numeric: list[str]) -> dict[str, tuple[str, str]]:
    """{per_unit_column: (count_column, total_column)} where count x per-unit ~ total on >= 95% of rows."""
    found: dict[str, tuple[str, str]] = {}
    if len(numeric) < 3 or len(df) < 5:
        return found
    sample = df[numeric].apply(pd.to_numeric, errors="coerce")
    if len(sample) > 20_000:
        sample = sample.sample(20_000, random_state=0)
    for count, unit, total in itertools.permutations(numeric[:14], 3):
        if unit in found:
            continue
        a, b, c = sample[count], sample[unit], sample[total]
        ok = a.notna() & b.notna() & c.notna() & (c.abs() > 0)
        if ok.sum() < 5:
            continue
        counts = a[ok]
        if not ((counts == counts.round()) & (counts >= 1)).all() or counts.nunique() < 2:
            continue  # the "count" must look like a count: whole numbers from 1 up
        close = np.isclose(a[ok] * b[ok], c[ok], rtol=0.02, atol=0.01)
        if close.mean() >= 0.95:
            found[unit] = (count, total)
    return found


def classify_columns(
    profile: DatasetProfile, df: pd.DataFrame, entities: Optional[list[DetectedEntity]] = None
) -> dict[str, AdditivityInfo]:
    """Classify every numeric column once and stamp the verdict on ``ColumnProfile.additivity``."""
    entities = entities or []
    by_entity = {e.column_name: e for e in entities}
    has_date = any(c.physical_type in _DATES and c.name in df.columns and is_calendar_date(df[c.name]) for c in profile.columns)
    numeric = [c for c in profile.columns if c.physical_type in _NUMERIC and c.name in df.columns]
    key = _item_key(profile, entities)
    triples = _unit_times_count(df, [c.name for c in numeric if not c.identifier])
    totals = {total for _, total in triples.values()}
    counts = {count for count, _ in triples.values()}

    out: dict[str, AdditivityInfo] = {}
    for column in numeric:
        evidence = _name_evidence(column.name) + _value_evidence(column, df[column.name], len(df))

        entity = by_entity.get(column.name)
        entity_type = entity.entity_type if entity else column.semantic_type
        if entity_type in (SemanticType.REVENUE, SemanticType.PROFIT, SemanticType.COST, SemanticType.QUANTITY):
            evidence.append(Evidence("entity", Additivity.ADDITIVE, W_ENTITY, {"entity": str(entity_type)}, f"detected as {entity_type}"))

        if key and key != column.name:
            repeats = _repeats_per_item(df, column.name, key)
            if repeats and repeats[0] >= 0.8:
                evidence.append(Evidence("repeats_per_item", Additivity.NON_ADDITIVE, W_VALUE, {"item": key, "share": round(repeats[0], 3), "items": repeats[1]},
                                         f"the value is the same on every row of the same '{key}' ({repeats[0]:.0%} of {repeats[1]} items)"))
        if column.name in triples:
            count, total = triples[column.name]
            evidence.append(Evidence("unit_times_count", Additivity.NON_ADDITIVE, W_STRONG, {"count": count, "total": total},
                                     f"'{count}' x '{column.name}' gives '{total}' on nearly every row, so '{column.name}' is per item"))
        elif column.name in totals:
            evidence.append(Evidence("is_line_total", Additivity.ADDITIVE, W_WEAK, {}, "it equals a quantity times a per-item column on nearly every row: a line total"))
        elif column.name in counts:
            evidence.append(Evidence("is_count", Additivity.ADDITIVE, W_WEAK, {}, "it is the quantity that a per-item column is multiplied by"))

        # A level over time needs time: without a date column a stock column is one snapshot, which adds up fine.
        semi = [e for e in evidence if e.klass is Additivity.SEMI_ADDITIVE]
        if semi and not has_date:
            evidence = [e for e in evidence if e.klass is not Additivity.SEMI_ADDITIVE]
            evidence.append(Evidence("snapshot_no_date", Additivity.ADDITIVE, W_NAME, {}, "it looks like a stock level, but there is no date column, so it is one snapshot and adding items is fine"))
        elif semi:
            evidence.append(Evidence("has_date", Additivity.SEMI_ADDITIVE, W_WEAK, {}, "the dataset has a date column, so this level is recorded over time"))

        info = _decide(column.name, evidence)
        column.additivity = info
        out[column.name] = info
    return out


def _decide(name: str, evidence: list[Evidence]) -> AdditivityInfo:
    score = {klass: 0.0 for klass in Additivity}
    for item in evidence:
        score[item.klass] += item.weight
    if not any(score.values()):
        return AdditivityInfo(
            name, Additivity.ADDITIVE, "nothing in the name or the values says how to aggregate it, so it is treated as a quantity",
            DEFAULT_ADDITIVE_CONFIDENCE, (Evidence("no_evidence", Additivity.ADDITIVE, 0.0, {}, "no evidence either way"),),
        )
    best = max(score.values())
    winner = next(k for k in _SAFETY_ORDER if score[k] == best)
    runner_up = max(v for k, v in score.items() if k is not winner)
    confidence = best / (best + runner_up + 1.0)
    top = max((e for e in evidence if e.klass is winner), key=lambda e: e.weight)
    return AdditivityInfo(name, winner, top.text, confidence, tuple(sorted(evidence, key=lambda e: -e.weight)))
