"""High / medium / low confidence in a KPI, with the reasons, from its trace and flags only.

Negatives: a warning on the KPI, not useful, a column chosen only by detected type (no name matched, and nobody confirmed
it), a column whose aggregation class was a guess. Positives are listed too (the engine agreed, it makes sense, it varies).
No negatives is high, one is medium, two or more is low.
"""

from __future__ import annotations

from app.core.config import get_settings
from app.intelligence.kpi.reasons import Reason, reason
from app.intelligence.kpi.additivity import Additivity
from app.models.kpi_recommendation import KPIRecommendation


def assess(kpi: KPIRecommendation) -> tuple[str, list[Reason]]:
    trace = kpi.trace
    floor = get_settings().additivity_min_confidence
    positives: list[Reason] = []
    negatives: list[Reason] = []

    if trace is not None and trace.engine_check is not None and trace.engine_check.passed:
        positives.append(reason("conf.engine_agreed"))
    if kpi.sensible and not kpi.warnings:
        positives.append(reason("conf.sensible"))
    elif kpi.warnings:
        negatives.append(reason("conf.warnings"))
    if kpi.useful:
        positives.append(reason("conf.useful"))
    else:
        negatives.append(reason("conf.not_useful"))

    if trace is not None:
        you = any(d.set_by == "you" for d in trace.roles)
        weak = any(
            d.set_by != "you" and d.chosen and next((c.score[0] for c in d.considered if c.column == d.chosen), 0) == 0
            for d in trace.roles
        )
        unsure = any(
            info["confidence"] < floor and info["class"] == Additivity.ADDITIVE.value for info in trace.additivity
        )
        if you:
            positives.append(reason("conf.you_set"))
        if weak or unsure:
            negatives.append(reason("conf.column_unsure"))

    level = "high" if not negatives else "medium" if len(negatives) == 1 else "low"
    return level, [*positives, *negatives]
