"""When PowerPilot is unsure what a column (or the whole dataset) is, it should ask once instead of guessing.

The rule (``is_ambiguous``) looks at the two best candidates and their scores:

* **low confidence**: the best score is below ``threshold``; or
* **close call**: the runner-up is within ``margin`` of the best.

Both only matter when the best candidate is at least ``floor``: a column that matched nothing well is simply "unknown", and
asking "is it retail (14%) or finance (11%)?" would be noise, not help. The same goes for a runner-up below the floor,
which is not a real rival.

``build_questions`` turns the ambiguous columns and domain into at most ``max_questions`` short questions, most
consequential first (money measures before everything else, then the narrowest margins), each with the two candidates
and a "neither" answer. Answers come back through ``POST /datasets/{id}/confirm`` as overrides.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional, Sequence

from app.common.enums import DatasetDomain, SemanticType

DEFAULT_MARGIN = 0.15
DEFAULT_THRESHOLD = 0.6
DEFAULT_FLOOR = 0.25
NEITHER = "unknown"

# What a wrong answer would break the most: money and counts drive KPIs, so they are asked about first.
_CONSEQUENCE = {
    SemanticType.REVENUE: 0, SemanticType.PROFIT: 0, SemanticType.COST: 0, SemanticType.QUANTITY: 1,
    SemanticType.CUSTOMER: 2, SemanticType.PRODUCT: 2, SemanticType.DATE: 2, SemanticType.REGION: 3,
    SemanticType.EMPLOYEE: 3, SemanticType.IDENTIFIER: 4,
}
_LABELS = {
    "revenue": "revenue", "profit": "profit", "cost": "cost", "quantity": "a quantity", "customer": "a customer field",
    "product": "a product field", "date": "a date", "region": "a region", "employee": "an employee field",
    "identifier": "an ID", "unknown": "none of these",
    "retail": "retail", "finance": "finance", "hr": "HR", "healthcare": "healthcare", "marketing": "marketing",
    "logistics": "logistics",
}


@dataclass(frozen=True)
class Candidate:
    label: str
    score: float

    def to_dict(self) -> dict:
        return {"type": self.label, "confidence": round(self.score, 4)}


def is_ambiguous(
    candidates: Sequence[Candidate],
    *,
    threshold: float = DEFAULT_THRESHOLD,
    margin: float = DEFAULT_MARGIN,
    floor: float = DEFAULT_FLOOR,
) -> bool:
    """True when the best candidate is plausible but either weak (< ``threshold``) or too close to the runner-up."""
    ranked = sorted(candidates, key=lambda c: c.score, reverse=True)
    if not ranked or ranked[0].score < floor:
        return False
    best = ranked[0].score
    if best < threshold:
        return True
    return len(ranked) > 1 and ranked[1].score >= floor and best - ranked[1].score < margin


@dataclass(frozen=True)
class Option:
    value: str
    label: str
    score: Optional[float] = None

    def to_dict(self) -> dict:
        return {"value": self.value, "label": self.label, "score": self.score}


@dataclass(frozen=True)
class ConfirmQuestion:
    kind: str  # "column" | "domain"
    prompt: str
    options: tuple[Option, ...]
    current: str  # what PowerPilot would use if nobody answers
    column: Optional[str] = None
    examples: tuple[str, ...] = ()
    margin: float = 0.0  # best minus runner-up, for ordering

    def to_dict(self) -> dict:
        return {
            "kind": self.kind, "column": self.column, "prompt": self.prompt, "current": self.current,
            "examples": list(self.examples), "options": [o.to_dict() for o in self.options],
        }


@dataclass(frozen=True)
class Confirmation:
    """What there is to ask: the questions to show now, and how many were ambiguous in all."""

    questions: tuple[ConfirmQuestion, ...] = ()
    ambiguous_total: int = 0
    notes: list = field(default_factory=list)


def _label(value: str) -> str:
    return _LABELS.get(value, value)


def build_questions(profile, *, max_questions: int = 5) -> Confirmation:
    """The questions worth asking about ``profile`` (a DatasetProfile that has been through entity detection and classification)."""
    questions: list[ConfirmQuestion] = []

    for column in profile.columns:
        if not getattr(column, "ambiguous", False) or getattr(column, "confirmed", False) or not column.candidates:
            continue
        top = column.candidates[:2]
        options = [Option(c["type"], _label(c["type"]).capitalize() if c["type"] != "unknown" else "None of these", c["confidence"]) for c in top]
        if all(o.value != NEITHER for o in options):
            options.append(Option(NEITHER, "Neither", None))
        names = " or ".join(_label(c["type"]) for c in top)
        questions.append(
            ConfirmQuestion(
                kind="column",
                column=column.name,
                prompt=f"Is `{column.name}` {names}?",
                options=tuple(options),
                current=str(getattr(column.semantic_type, "value", column.semantic_type)),
                examples=tuple(str(v) for v in column.sample_values[:3]),
                margin=top[0]["confidence"] - (top[1]["confidence"] if len(top) > 1 else 0.0),
            )
        )

    questions.sort(key=lambda q: (_CONSEQUENCE.get(_semantic(q.options[0].value), 5), q.margin, q.column or ""))

    if getattr(profile, "domain_ambiguous", False) and not getattr(profile, "domain_confirmed", False) and profile.candidate_domains:
        top = profile.candidate_domains[:2]
        options = [Option(r.domain.value, _label(r.domain.value).capitalize(), round(r.confidence, 4)) for r in top]
        options.append(Option(DatasetDomain.UNKNOWN.value, "None of these", None))
        questions.insert(
            0,
            ConfirmQuestion(
                kind="domain",
                prompt="What kind of data is this?",
                options=tuple(options),
                current=profile.detected_domain.value,
                margin=top[0].confidence - (top[1].confidence if len(top) > 1 else 0.0),
            ),
        )
    return Confirmation(tuple(questions[:max_questions]), len(questions))


def _semantic(value: str) -> Optional[SemanticType]:
    try:
        return SemanticType(value)
    except ValueError:
        return None
