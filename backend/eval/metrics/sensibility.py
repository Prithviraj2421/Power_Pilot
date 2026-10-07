"""Nonsense-measure rate: how many emitted KPIs add up something that must not be added up?

A KPI is a *nonsense measure* when its exported DAX text contains SUM over a column the hand labels (eval/aggregation.py) call
non-additive or an identifier, or over a semi-additive level without taking its last value. It is judged from the DAX string
and the labels, with no code shared with the classifier or the gate under test.
"""

from __future__ import annotations

import re
from typing import Any

from eval.aggregation import UNSAFE

_SUM = re.compile(r"\bSUM\('(?:[^']|'')+'\[((?:[^\]]|\]\])+)\]\)")


def summed_columns(dax: str) -> list[str]:
    return [m.replace("]]", "]") for m in _SUM.findall(dax or "")]


def nonsense_rows(dataset: str, labels: dict[str, str], run: Any, system: str) -> list[dict]:
    rows = []
    for kpi in run.result.kpi_report.all_kpis:
        last_value = "LASTNONBLANK" in (kpi.formula or "")
        bad = [
            c for c in summed_columns(kpi.formula)
            if labels.get(c) in UNSAFE or (labels.get(c) == "semi_additive" and not last_value)
        ]
        rows.append({"dataset": dataset, "system": system, "kpi": kpi.name, "formula": kpi.formula, "nonsense": bool(bad), "columns": ";".join(sorted(set(bad)))})
    return rows


def classifier_rows(dataset: str, labels: dict[str, str], result: Any) -> list[dict]:
    """Two-sided check of the additivity classifier on the hand-labelled columns it classified.

    A column is *refused* when the classifier is firm (confidence at the gate's floor) that it must not be added up. Refusing every
    unsafe column is easy if you also refuse every sum, so the rate of legitimate sums refused is reported next to it.
    """
    from app.core.config import get_settings

    floor = get_settings().additivity_min_confidence
    rows = []
    for column in result.dataset_profile.columns:
        label = labels.get(column.name)
        info = column.additivity
        if info is None or label in (None, "ambiguous"):
            continue
        refused = info.klass.value in UNSAFE and info.confidence >= floor
        rows.append({"dataset": dataset, "column": column.name, "label": label, "predicted": info.klass.value,
                     "confidence": round(info.confidence, 3), "refused": refused})
    return rows


def classifier_score(rows: list[dict]) -> dict[str, Any]:
    unsafe = [r for r in rows if r["label"] in UNSAFE]
    additive = [r for r in rows if r["label"] == "additive"]
    caught = sum(r["refused"] for r in unsafe)
    wrong = sum(r["refused"] for r in additive)
    return {
        "unsafe_columns": len(unsafe), "refused": caught, "recall": caught / len(unsafe) if unsafe else None,
        "additive_columns": len(additive), "wrongly_refused": wrong, "false_refusal_rate": wrong / len(additive) if additive else None,
    }


def score(rows: list[dict]) -> dict[str, Any]:
    emitted = len(rows)
    nonsense = sum(r["nonsense"] for r in rows)
    return {"emitted": emitted, "nonsense": nonsense, "nonsense_rate": nonsense / emitted if emitted else None}
