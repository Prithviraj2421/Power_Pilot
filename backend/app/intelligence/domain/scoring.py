"""One way of scoring a dataset against a business domain, shared by every domain classifier.

Two kinds of evidence, combined so that either can carry a domain but neither can on a thin basis:

* **Vocabulary**: distinct domain words found as whole tokens in column names (CamelCase split, plurals accepted). Each further
  distinct word adds less than the one before: one word is a hint (0.35), two start to be convincing (0.58), four are near-certain (0.82).
* **Entities**: the semantic types the entity detector found, weighted by how SPECIFIC each is. A date, an id or a region turns up in
  every domain, so it is worth little; an employee column belongs to HR alone, so it is worth a lot. The weight of an entity is
  1 / (number of domains that list it), which a test recomputes from the registry so this table cannot go stale.

``confidence = 1 - (1 - 0.9 * vocabulary) * (1 - 0.6 * entities)``: a noisy-or, so two weak lines of evidence add up and one strong one
stands alone, while a table that merely has a date and an id scores far below the threshold.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

from app.common.enums import SemanticType
from app.common.keyword_match import split_camel_case, matched_keywords

# 1 / (number of domain classifiers listing the entity). Checked against the registry by tests/domain/test_domain_scoring.py.
ENTITY_SPECIFICITY: dict[SemanticType, float] = {
    SemanticType.DATE: 1 / 6,
    SemanticType.REGION: 1 / 6,
    SemanticType.COST: 1 / 6,
    SemanticType.IDENTIFIER: 1 / 5,
    SemanticType.CUSTOMER: 1 / 4,
    SemanticType.REVENUE: 1 / 3,
    SemanticType.PROFIT: 1 / 2,
    SemanticType.PRODUCT: 1 / 2,
    SemanticType.QUANTITY: 1 / 2,
    SemanticType.EMPLOYEE: 1 / 2,
}

VOCABULARY_DECAY = 0.65  # vocabulary = 1 - decay ** (distinct hits, a shared word counting half)
WEAK_HIT = 0.5
VOCABULARY_WEIGHT = 0.9
ENTITY_WEIGHT = 0.6
PRIMARY_MULTIPLIER = 2.0


@dataclass(frozen=True)
class DomainScore:
    confidence: float
    vocabulary: float
    entities: float
    matched_words: tuple[str, ...]
    found_primary: frozenset[SemanticType]
    found_secondary: frozenset[SemanticType]


def _variants(word: str) -> set[str]:
    return {word, word + "s", word + "es"}


def matched_vocabulary(column_names: Iterable[str], words: Iterable[str]) -> set[str]:
    """The distinct domain words that appear as whole tokens in any column name."""
    names = [split_camel_case(str(n)).lower() for n in column_names]
    found: set[str] = set()
    for word in words:
        variants = _variants(word)
        if any(matched_keywords(name, variants) for name in names):
            found.add(word)
    return found


def entity_evidence(found_primary: set[SemanticType], found_secondary: set[SemanticType], primary: set[SemanticType], secondary: set[SemanticType]) -> float:
    def weight(entity: SemanticType) -> float:
        return ENTITY_SPECIFICITY.get(entity, 0.25)

    total = sum(PRIMARY_MULTIPLIER * weight(e) for e in primary) + sum(weight(e) for e in secondary)
    got = sum(PRIMARY_MULTIPLIER * weight(e) for e in found_primary) + sum(weight(e) for e in found_secondary)
    return got / total if total else 0.0


def score_domain(
    profile, words: set[str], primary: set[SemanticType], secondary: set[SemanticType], weak_words: set[str] = frozenset()
) -> DomainScore:
    columns = list(getattr(profile, "columns", None) or [])
    kinds = {c.semantic_type for c in columns if getattr(c, "semantic_type", None)}
    hits = matched_vocabulary((c.name for c in columns if getattr(c, "name", None)), words)
    found_primary, found_secondary = primary & kinds, secondary & kinds
    hit_weight = sum(WEAK_HIT if word in weak_words else 1.0 for word in hits)
    vocabulary = 1.0 - VOCABULARY_DECAY ** hit_weight
    entities = entity_evidence(found_primary, found_secondary, primary, secondary)
    confidence = 1.0 - (1.0 - VOCABULARY_WEIGHT * vocabulary) * (1.0 - ENTITY_WEIGHT * entities)
    return DomainScore(
        round(float(confidence), 4), vocabulary, entities, tuple(sorted(hits)), frozenset(found_primary), frozenset(found_secondary)
    )
