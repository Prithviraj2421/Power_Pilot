"""The shared classify() of every domain plugin: a plugin only declares its domain, entities and words."""

from __future__ import annotations

from typing import Any

from app.common.enums import DatasetDomain, SemanticType
from app.intelligence.domain.base_domain_classifier import BaseDomainClassifier
from app.intelligence.domain.scoring import score_domain
from app.models.domain_detection_result import DomainDetectionResult


class VocabularyDomainClassifier(BaseDomainClassifier):
    """Scores a profile with ``scoring.score_domain`` from three declarations."""

    domain: DatasetDomain
    primary_entities: set[SemanticType]
    secondary_entities: set[SemanticType]
    keywords: set[str]
    weak_keywords: set[str] = set()

    def classify(self, profile: Any) -> DomainDetectionResult:
        score = score_domain(profile, self.keywords, self.primary_entities, self.secondary_entities, self.weak_keywords)
        found = score.found_primary | score.found_secondary
        missing = self.primary_entities - score.found_primary
        label = self.domain.value.upper()

        evidence: list[str] = []
        if score.matched_words:
            evidence.append(f"Column names use {len(score.matched_words)} {self.domain.value} word(s): {', '.join(score.matched_words[:5])}.")
        if score.found_primary:
            evidence.append(f"Found {len(score.found_primary)} of {len(self.primary_entities)} primary {self.domain.value} entity types.")
        if score.found_secondary:
            evidence.append(f"Found {len(score.found_secondary)} of {len(self.secondary_entities)} secondary {self.domain.value} entity types.")

        if score.confidence >= 0.6:
            reasoning = f"Strong match for {label}: {len(score.matched_words)} domain word(s) and specific entity types."
        elif score.confidence >= 0.3:
            reasoning = f"Partial match for {label} based on some vocabulary or entity evidence."
        else:
            reasoning = f"Insufficient evidence to classify as {label} domain."

        return DomainDetectionResult(
            domain=self.domain,
            confidence=score.confidence,
            matched_entities=tuple(found),
            missing_entities=tuple(missing),
            evidence=tuple(evidence),
            reasoning=reasoning,
        )
