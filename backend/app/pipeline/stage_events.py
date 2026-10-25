"""Progress events from the pipeline: which stage is running, and what it found when it finished.

The numbers in an event are computed from that stage's own output (columns typed, KPIs verified and rejected, findings thrown away as noise), never
estimated: the UI shows them as they are. A fact is ``{"label", "value", "unit"}`` (unit: count, percent, fraction) with an optional ``text`` for a word
that goes with it (the domain's name); ``summary`` is one plain sentence for screen readers and for views that cannot draw facts.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

from app.common.enums import SemanticType

# The pipeline's stages in order. tests/pipeline/test_stage_events.py keeps this equal to the "# Stage N:" comments in intelligence_pipeline.py,
# which is also where the landing page's stage names come from.
STAGE_LABELS: tuple[str, ...] = (
    "Data Quality & Preparation Engine",
    "Schema Analyzer",
    "Entity Detector",
    "Domain Classifier",
    "KPI Engine",
    "Business Profiler",
    "Data Intelligence Engine",
    "Insight Engine",
    "Relationship Engine",
    "Dashboard Recommendation Engine",
    "Strategic Decision Engine",
    "Assemble the result",
)

Fact = dict[str, Any]


def fact(label: str, value: float, unit: str = "count", text: Optional[str] = None) -> Fact:
    out: Fact = {"label": label, "value": value, "unit": unit}
    if text is not None:
        out["text"] = text
    return out


@dataclass(frozen=True)
class StageEvent:
    stage: int  # 1-based, as in the pipeline's own comments
    label: str
    status: str  # running | done | skipped
    summary: str = ""
    facts: tuple[Fact, ...] = ()
    extra: dict[str, Any] = field(default_factory=dict)  # data a view can draw (the typed columns of stage 3)
    duration_ms: Optional[int] = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "stage": self.stage,
            "label": self.label,
            "status": self.status,
            "summary": self.summary,
            "facts": list(self.facts),
            "extra": self.extra,
            "duration_ms": self.duration_ms,
        }


Callback = Callable[[StageEvent], None]


class StageReporter:
    """Times each stage and passes ``running`` / ``done`` / ``skipped`` events to the callback. With no callback every call does nothing."""

    def __init__(self, callback: Optional[Callback] = None) -> None:
        self._callback = callback
        self._started: dict[int, float] = {}

    def start(self, stage: int) -> None:
        self._started[stage] = time.perf_counter()
        self._emit(StageEvent(stage, STAGE_LABELS[stage - 1], "running"))

    def done(self, stage: int, summary: str = "", facts: tuple[Fact, ...] = (), extra: Optional[dict[str, Any]] = None) -> None:
        began = self._started.get(stage)
        ms = int((time.perf_counter() - began) * 1000) if began is not None else None
        self._emit(StageEvent(stage, STAGE_LABELS[stage - 1], "done", summary, facts, extra or {}, ms))

    def skipped(self, stage: int, summary: str) -> None:
        self._emit(StageEvent(stage, STAGE_LABELS[stage - 1], "skipped", summary))

    def _emit(self, event: StageEvent) -> None:
        if self._callback is not None:
            self._callback(event)


def _plural(n: int, one: str, many: Optional[str] = None) -> str:
    return f"{n} {one if n == 1 else (many or one + 's')}"


# -- what each stage found, from its own output ------------------------------------------------------------------


def quality_summary(quality: Any, prep: Any) -> tuple[str, tuple[Fact, ...]]:
    issues = int(quality.total_issues_count)
    removed = int(prep.rows_removed)
    grade = quality.grade.value
    summary = f"Quality grade {grade}: {_plural(issues, 'issue')} found, {_plural(removed, 'row')} removed."
    return summary, (fact("Issues found", issues), fact("Rows removed", removed), fact("Quality score", float(quality.overall_score), "percent", text=grade))


def schema_summary(profile: Any) -> tuple[str, tuple[Fact, ...]]:
    columns = len(profile.columns)
    return f"{_plural(columns, 'column')} typed.", (fact("Columns typed", columns),)


def entity_summary(profile: Any) -> tuple[str, tuple[Fact, ...], dict[str, Any]]:
    typed = [{"name": c.name, "role": c.semantic_type.value} for c in profile.columns if c.semantic_type != SemanticType.UNKNOWN]
    unknown = len(profile.columns) - len(typed)
    summary = f"{_plural(len(typed), 'column')} given a meaning from its name; {unknown} left unknown."
    return summary, (fact("Columns with a meaning", len(typed)), fact("Left unknown", unknown)), {"columns": typed}


def domain_summary(profile: Any, ambiguous_total: int) -> tuple[str, tuple[Fact, ...]]:
    domain = profile.detected_domain.value
    confidence = float(profile.domain_confidence)
    if domain == "unknown":
        return "Domain: unknown (not sure enough to name one).", (fact("Domain", confidence, "fraction", text="unknown"),)
    summary = f"Domain: {domain}, {confidence:.0%} sure." + (f" {_plural(ambiguous_total, 'thing')} to confirm." if ambiguous_total else "")
    return summary, (fact("Domain", confidence, "fraction", text=domain), fact("To confirm", ambiguous_total))


def kpi_summary(report: Any) -> tuple[str, tuple[Fact, ...]]:
    verified = len(report.all_kpis)
    rejected = len(report.rejected_kpis)
    return f"{_plural(verified, 'KPI')} verified, {rejected} rejected.", (fact("KPIs verified", verified), fact("KPIs rejected", rejected))


def profile_summary(business: Any) -> tuple[str, tuple[Fact, ...]]:
    measures, dimensions = len(business.measures), len(business.dimensions)
    return f"{_plural(measures, 'measure')} and {_plural(dimensions, 'dimension')} sorted.", (fact("Measures", measures), fact("Dimensions", dimensions))


def intelligence_summary(report: Any) -> tuple[str, tuple[Fact, ...]]:
    tested, rejected = int(report.tests_run), int(report.rejected_as_noise)
    return f"{_plural(tested, 'relationship')} tested, {rejected} thrown out as likely noise.", (fact("Tested", tested), fact("Rejected as noise", rejected))


def insight_summary(report: Any) -> tuple[str, tuple[Fact, ...]]:
    kept = len(report.insights)
    return f"{_plural(kept, 'finding')} kept.", (fact("Findings kept", kept),)


def relationship_summary(report: Any) -> tuple[str, tuple[Fact, ...]]:
    n = len(report.all_relationships)
    return f"{_plural(n, 'link')} found between columns.", (fact("Links found", n),)


def dashboard_summary(report: Any) -> tuple[str, tuple[Fact, ...]]:
    tabs = len(report.tabs)
    widgets = sum(len(t.widgets) for t in report.tabs)
    return f"{_plural(tabs, 'tab')} with {_plural(widgets, 'widget')} chosen.", (fact("Tabs", tabs), fact("Widgets", widgets))


def decision_summary(report: Any) -> tuple[str, tuple[Fact, ...]]:
    n = len(report.primary_decisions)
    if n == 0:
        return "Nothing in this data calls for a decision.", (fact("Decisions", 0),)
    return f"{_plural(n, 'decision')} worked out from the data.", (fact("Decisions", n),)
