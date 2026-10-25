from dataclasses import dataclass
from typing import Any

from app.common.enums import Priority


@dataclass(slots=True, frozen=True)
class KPIRecommendation:
    """
    Represents a KPI recommended by PowerPilot, complete with DAX formula and thresholds.
    """

    name: str
    priority: Priority
    confidence: float
    reason: str
    formula: str | None = None
    target_threshold: str | None = None
    business_impact: str | None = None

    # Set by the KPI engine's verification gate. ``verified`` means every referenced column
    # exists with a usable type, the DAX and pandas compilers agree on the columns, and the
    # value computed on the cleaned dataset is finite. ``computed_value`` is that value.
    computed_value: float | None = None
    verified: bool = False
    verification_note: str = ""

    # What the KPI is, so it can be explained, restricted to one month or rebuilt with another column. ``expression`` is the IR.
    expression: Any = None
    question: str = ""
    # Second gate: does it make sense to calculate it this way (never SUM a price)? ``warnings`` are flags that did not reject it.
    sensible: bool = True
    warnings: tuple[str, ...] = ()
    # Third: is it worth showing? 0-1 and why; ``useful`` is False for a constant or a near-duplicate of a simpler KPI.
    usefulness_score: float | None = None
    useful: bool = True
    usefulness_reasons: tuple[str, ...] = ()
    # What the engine actually did while building it (a ``KPITrace``), recorded, never written afterwards.
    trace: Any = None
    # Added because the domain plugin found only a few KPIs: one per numeric column, listed after the domain's own.
    generic: bool = False
    # How the value is written: money | percent | count | number (``intelligence/kpi/value_kind.py``); empty when the KPI has no expression.
    value_kind: str = ""
