"""Explanation faithfulness: does every number on a KPI's explanation card trace to the recorded trace or the computed values?

The card is built from the decision trace, so this should be 100%. It is checked independently anyway: every number in every
sentence of the card (all languages) is read back out of the text and must be one of the numbers the card could legitimately state.

A number is allowed when it is: a recorded fact (the value, row counts, counts of rows left out, the spot-check value); a numeric
parameter of a recorded reason (shares, spreads, correlations; fractions are also allowed as percentages); a literal of the
formula (a year, a scale, a threshold) or a filter value; or a row label or value read from the owner's own rows. Names (column
names, categories, the KPI's name, the spot-check label) are removed first: "Item 12" is a name, not a claim.
"""

from __future__ import annotations

import re
from typing import Any, Iterable

import pandas as pd

from app.intelligence.kpi.ir import columns_of
from app.intelligence.llm.facts import find_numbers, is_trivial
from app.models.kpi_recommendation import KPIRecommendation

_LITERAL = re.compile(r"-?\d+(?:\.\d+)?")


def card_texts(card: dict[str, Any]) -> list[str]:
    """Every sentence of the card a person reads (the DAX itself is not prose; its plain-words lines are)."""
    texts = [
        card["name"], card["question"], card["how"], card["rows"]["summary"], card["rows"]["note"], card["confidence"]["text"],
        card["check"]["question"], card["usefulness"]["text"],
    ]
    if card.get("value_text"):
        texts.append(card["value_text"])
    if card.get("value_words"):
        texts.append(card["value_words"])
    texts += [item["text"] for item in card["why_columns"]]
    texts += [alt["reason"] for item in card["why_columns"] for alt in item["alternatives"]]
    texts += [item["reason"] for item in card["additivity"]]
    texts += [item["text"] for item in card["left_out"]]
    texts += card["confidence"]["reasons"] + card["usefulness"]["reasons"] + card["warnings"] + card["notes"]
    texts += [line["text"] for line in card["technical"]["lines"] if line["text"]]
    return [t for t in texts if t]


def _numbers_in(value: Any) -> Iterable[float]:
    if isinstance(value, bool):
        return
    if isinstance(value, (int, float)):
        yield float(value)
    elif isinstance(value, dict):
        for item in value.values():
            yield from _numbers_in(item)
    elif isinstance(value, (list, tuple)):
        for item in value:
            yield from _numbers_in(item)


def _reasons(kpi: KPIRecommendation) -> list[Any]:
    trace = kpi.trace
    reasons: list[Any] = list(trace.notes) + list(trace.warnings)
    for gate in trace.gates:
        reasons += list(gate.reasons)
    if trace.rows:
        reasons += [s.reason for s in trace.rows.skipped]
    for decision in trace.roles:
        for item in decision.considered:
            reasons += list(item.evidence) + ([item.rejected] if item.rejected else [])
    return reasons


def allowed_numbers(card: dict[str, Any], kpi: KPIRecommendation, frame: pd.DataFrame) -> set[float]:
    allowed: set[float] = set()
    for fact in card["facts"]:
        allowed.add(float(fact["value"]))
    trace = kpi.trace
    for reason in _reasons(kpi):
        for n in _numbers_in(reason.params):
            allowed.update({n, n * 100})
    for info in trace.additivity:
        for n in _numbers_in([e["params"] for e in info["evidence"]]):
            allowed.update({n, n * 100})
        allowed.add(float(info["confidence"]) * 100)
    if trace.rows:
        allowed.update({float(trace.rows.total), float(trace.rows.used)})
        for skipped in trace.rows.skipped:
            allowed.update(float(e) for e in skipped.examples if isinstance(e, (int, float)))
            allowed.add(float(skipped.count))
    if card["check"].get("filter_ir"):
        allowed.update(_numbers_in([f["value"] for f in card["check"]["filter_ir"]]))
    for literal in _LITERAL.findall(kpi.formula or ""):
        allowed.add(float(literal))
    if kpi.usefulness_score is not None:
        allowed.add(float(kpi.usefulness_score))
    for column in columns_of(kpi.expression):
        if column in frame.columns:
            allowed.update(float(v) for v in pd.to_numeric(frame[column].head(20), errors="coerce").dropna())
    for row in card["rows"]["sample"]:
        allowed.update(_numbers_in(list(row.values())))
    return allowed


def _strip_names(text: str, names: Iterable[str]) -> str:
    """Remove names (columns, categories, the KPI's name) so their digits are not read as claims. Only whole names, and only
    ones with a letter in them: a category value like "7" or "428" must not cut a real number such as 7,556 in two."""
    for name in sorted({n for n in names if n and any(c.isalpha() for c in n)}, key=len, reverse=True):
        text = re.sub(r"(?<![\w.,])" + re.escape(name) + r"(?![\w,]|\.\d)", " ", text)
    return text


def unexplained_numbers(card: dict[str, Any], kpi: KPIRecommendation, frame: pd.DataFrame) -> list[str]:
    """The numbers on the card that nothing in the trace or the computed values accounts for (empty = faithful)."""
    allowed = allowed_numbers(card, kpi, frame)
    names = [kpi.name, card["check"].get("label", ""), *columns_of(kpi.expression), *[str(c) for c in frame.columns]]
    for column in frame.columns:
        if frame[column].dtype == object or str(frame[column].dtype) in ("str", "string", "category"):
            names += [str(v) for v in frame[column].dropna().unique()[:200]]
    names += [a["column"] for a in card["additivity"]]
    stray: list[str] = []
    for text in card_texts(card):
        for mention in find_numbers(_strip_names(text, names)):
            if is_trivial(mention):
                continue
            tolerance = max(mention.tolerance, 1e-9) + 1e-9 * abs(mention.value)
            if not any(abs(mention.value - a) <= tolerance for a in allowed):
                stray.append(f"{mention.token} in: {text[:90]}")
    return stray


def check_card(card: dict[str, Any], kpi: KPIRecommendation, frame: pd.DataFrame) -> tuple[int, list[str]]:
    """(how many non-trivial numbers the card states, the ones nothing accounts for)."""
    stray = unexplained_numbers(card, kpi, frame)
    names = [kpi.name, card["check"].get("label", ""), *columns_of(kpi.expression), *[str(c) for c in frame.columns]]
    checked = sum(
        1 for text in card_texts(card) for m in find_numbers(_strip_names(text, names)) if not is_trivial(m)
    )
    return checked, stray


def card_rows(dataset: str, result: Any, cleaned: pd.DataFrame, languages: tuple[str, ...] = ("en", "hi", "mr")) -> list[dict]:
    """Build the card of every KPI (shown or rejected) in every language and check every number on it."""
    from app.intelligence.explain.card import build_card
    from app.intelligence.explain.format import detect_currency
    from app.intelligence.kpi.column_resolver import ColumnResolver
    from app.intelligence.kpi.usefulness import main_dimension

    profile = result.dataset_profile
    currency = detect_currency([(c.name, c.physical_type) for c in profile.columns], cleaned)
    date_column = ColumnResolver(profile, result.detected_entities).date()
    dimension = main_dimension(profile, cleaned)
    rows = []
    for kpi in (*result.kpi_report.all_kpis, *result.kpi_report.rejected_kpis):
        if kpi.trace is None or kpi.expression is None:
            continue
        for lang in languages:
            card = build_card(kpi_id="x", dataset_id="x", kpi=kpi, df=cleaned, currency=currency, date_column=date_column, dimension=dimension, lang=lang)
            checked, stray = check_card(card, kpi, cleaned)
            rows.append({"dataset": dataset, "kpi": kpi.name, "lang": lang, "numbers_checked": checked, "unexplained": len(stray),
                         "faithful": not stray, "example": stray[0] if stray else ""})
    return rows
