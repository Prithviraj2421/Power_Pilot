"""A person's answers to "what is this column?" and "what kind of data is this?", applied to a profile.

Overrides are authoritative: the column gets that semantic type at confidence 1.0, is marked confirmed (never asked about
again) and its entry in the detected entities is replaced, so the KPI engine and everything after it see the confirmed
meaning. Domain overrides do the same for the dataset. They are applied after entity detection and, for the domain,
after classification, i.e. the pipeline re-runs from Stage 3 with them in force.
"""

from __future__ import annotations

from typing import Iterable, Optional

from app.common.enums import DatasetDomain, SemanticType
from app.models.dataset_profile import DatasetProfile
from app.models.detected_entity import DetectedEntity

CONFIRMED_REASON = "Confirmed by you."


class OverrideError(ValueError):
    """An override that cannot be applied. The message is safe to show a user."""


def validate_overrides(
    column_names: Iterable[str],
    column_overrides: Optional[dict[str, str]],
    domain_override: Optional[str],
) -> tuple[dict[str, str], Optional[str]]:
    """Check every column and value, returning them normalised. Raises ``OverrideError`` naming what is wrong."""
    known = set(column_names)
    valid_types = {s.value for s in SemanticType}
    valid_domains = {d.value for d in DatasetDomain}
    cleaned: dict[str, str] = {}
    problems: list[str] = []
    for column, value in (column_overrides or {}).items():
        kind = str(value).strip().lower()
        if column not in known:
            problems.append(f"the dataset has no column '{column}'")
        elif kind not in valid_types:
            problems.append(f"'{value}' is not a column type (choose from {', '.join(sorted(valid_types))})")
        else:
            cleaned[column] = kind
    domain = None
    if domain_override is not None:
        domain = str(domain_override).strip().lower()
        if domain not in valid_domains:
            problems.append(f"'{domain_override}' is not a domain (choose from {', '.join(sorted(valid_domains))})")
    if problems:
        raise OverrideError("; ".join(problems))
    return cleaned, domain


def apply_column_overrides(
    profile: DatasetProfile, entities: list[DetectedEntity], column_overrides: Optional[dict[str, str]]
) -> None:
    """Set the confirmed types on the profile and in ``entities`` (modified in place)."""
    if not column_overrides:
        return
    by_name = {c.name: c for c in profile.columns}
    for name, value in column_overrides.items():
        column = by_name.get(name)
        if column is None:  # the column no longer exists after cleaning: nothing to confirm
            continue
        kind = SemanticType(value)
        column.semantic_type = kind
        column.confidence = 1.0
        column.confirmed = True
        column.ambiguous = False
        column.candidates = [{"type": kind.value, "confidence": 1.0}]
        if kind is SemanticType.IDENTIFIER:
            column.identifier = True
        entities[:] = [e for e in entities if e.column_name != name]
        if kind is not SemanticType.UNKNOWN:
            entities.append(DetectedEntity(name, kind.value, 1.0, CONFIRMED_REASON))


def apply_domain_override(profile: DatasetProfile, domain: Optional[str]) -> None:
    if domain is None:
        return
    profile.detected_domain = DatasetDomain(domain)
    profile.domain_confidence = 0.0 if domain == DatasetDomain.UNKNOWN.value else 1.0
    profile.domain_confirmed = True
    profile.domain_ambiguous = False
