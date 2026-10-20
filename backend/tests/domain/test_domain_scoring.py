"""Domain scoring: specific evidence decides, generic evidence (a date, an id, one common word) cannot.

Before this, a table scored as a domain mostly because it had a date, an id or a region (which every table has): on realistic business
headers only 19 of 36 were recognised (the rest came back "unknown" below the threshold), while a bike-sharing table scored 0.47 as HR.
"""

from __future__ import annotations

import collections

import pandas as pd
import pytest

from app.common.enums import DatasetDomain, SemanticType
from app.intelligence.domain.classifiers import DOMAIN_CLASSIFIER_REGISTRY
from app.intelligence.domain.scoring import ENTITY_SPECIFICITY, matched_vocabulary, score_domain

from tests.domain.domain_probes import NEGATIVES, PROBES
from tests.domain.probe_runner import classify, run


# --- the probes (realistic headers, written before the rework) ---------------------------------------------------------------


def test_realistic_business_headers_are_recognised_and_never_mislabelled() -> None:
    result = run()
    wrong = [r for r in result["rows"] if r["truth"] != "unknown" and r["got"] not in (r["truth"], "unknown")]
    assert not wrong, wrong
    assert result["business_accuracy"] >= 0.9, [r for r in result["rows"] if r["truth"] != "unknown" and r["got"] != r["truth"]]
    assert result["negative_accuracy"] == 1.0, [r for r in result["rows"] if r["truth"] == "unknown" and r["got"] != "unknown"]


def test_there_are_enough_probes_to_mean_something() -> None:
    by_domain = collections.Counter(truth for _, truth, _ in PROBES)
    assert set(by_domain) == {d.value for d in DatasetDomain if d is not DatasetDomain.UNKNOWN}
    assert min(by_domain.values()) >= 6 and len(NEGATIVES) >= 8


# --- generic evidence cannot carry a domain -------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "columns",
    [
        ["Date", "ID", "Region", "Amount", "Notes"],  # only what every table has
        ["Date", "Source", "Amount", "Region"],  # one generic word
        ["No", "X1 transaction date", "X2 house age", "X3 distance to the nearest MRT station", "X4 number of convenience stores", "X5 latitude", "X6 longitude", "Y house price of unit area"],
        ["age", "job", "marital", "education", "default", "balance", "housing", "loan", "contact", "month", "duration", "campaign"],  # a bank's clients, not a ledger
        ["temperature", "humidity", "pressure", "wind speed", "timestamp"],
    ],
)
def test_a_table_with_only_generic_evidence_is_unknown(columns) -> None:
    got, confidence, ranked = classify(columns)
    assert got == "unknown", (got, ranked)


def test_a_date_an_id_and_a_region_alone_score_far_below_the_threshold() -> None:
    _, _, ranked = classify(["Date", "ID", "Region", "Notes"])
    assert max(score for _, score in ranked) < 0.3, ranked


def test_one_domain_word_is_a_hint_and_several_are_a_verdict() -> None:
    one = classify(["Patient", "Notes", "Date"])
    several = classify(["Patient", "Doctor", "Diagnosis", "Visit Date"])
    assert one[0] == "unknown" and one[2][0][1] < 0.5
    assert several[0] == "healthcare" and several[1] >= 0.6


# --- the pieces -------------------------------------------------------------------------------------------------------------------


def test_words_match_as_whole_tokens_with_plurals_and_camel_case() -> None:
    assert matched_vocabulary(["PatientVisits", "Doctors", "bed_no"], {"patient", "doctor", "bed", "ward"}) == {"patient", "doctor", "bed"}
    assert matched_vocabulary(["Overdue Days", "outpatient"], {"patient", "overdue"}) == {"overdue"}  # "outpatient" is not "patient"


def test_a_shared_word_counts_for_half_a_hit() -> None:
    from types import SimpleNamespace

    profile = SimpleNamespace(columns=[SimpleNamespace(name="balance", semantic_type=SemanticType.UNKNOWN), SimpleNamespace(name="loan", semantic_type=SemanticType.UNKNOWN)])
    strong = score_domain(profile, {"balance", "loan"}, set(), set())
    shared = score_domain(profile, {"balance", "loan"}, set(), set(), weak_words={"balance"})
    assert shared.vocabulary < strong.vocabulary and shared.confidence < strong.confidence


def test_each_further_word_adds_less_than_the_one_before() -> None:
    from types import SimpleNamespace

    words = {"a", "b", "c", "d"}
    scores = []
    for n in range(1, 5):
        profile = SimpleNamespace(columns=[SimpleNamespace(name=w, semantic_type=SemanticType.UNKNOWN) for w in sorted(words)[:n]])
        scores.append(score_domain(profile, words, set(), set()).vocabulary)
    gains = [b - a for a, b in zip(scores, scores[1:])]
    assert scores[0] == pytest.approx(0.35) and gains == sorted(gains, reverse=True) and scores[-1] < 1.0


def test_the_entity_specificity_table_is_one_over_the_number_of_domains_that_list_the_entity() -> None:
    """Recomputed from the registry so that adding or editing a classifier cannot leave the table stale."""
    uses: collections.Counter = collections.Counter()
    for cls in DOMAIN_CLASSIFIER_REGISTRY:
        for entity in cls.primary_entities | cls.secondary_entities:
            uses[entity] += 1
    assert set(uses) == set(ENTITY_SPECIFICITY)
    for entity, count in uses.items():
        assert ENTITY_SPECIFICITY[entity] == pytest.approx(1 / count), entity


def test_every_classifier_declares_its_domain_and_words_and_the_shared_words_are_a_subset() -> None:
    seen = set()
    for cls in DOMAIN_CLASSIFIER_REGISTRY:
        assert cls.domain not in seen
        seen.add(cls.domain)
        assert len(cls.keywords) >= 20 and cls.weak_keywords <= cls.keywords and cls.weak_keywords, cls.__name__
        assert cls.primary_entities and not (cls.primary_entities & cls.secondary_entities)
        assert all(w == w.lower() and " " not in w for w in cls.keywords), cls.__name__


def test_generic_words_stay_out_of_every_vocabulary() -> None:
    for cls in DOMAIN_CLASSIFIER_REGISTRY:
        assert not ({"source", "medium", "segment", "provider", "position"} & cls.keywords), cls.__name__


def test_the_result_says_what_it_went_on() -> None:
    df = pd.DataFrame({"Patient": ["a"] * 5, "Doctor": ["b"] * 5, "Diagnosis": ["c"] * 5})
    from app.intelligence.domain.classifiers import HealthcareClassifier
    from app.intelligence.schema.schema_analyzer import SchemaAnalyzer

    profile = SchemaAnalyzer().analyze(df, dataset_name="x.csv")
    result = HealthcareClassifier().classify(profile)
    assert result.domain is DatasetDomain.HEALTHCARE and result.confidence > 0.5
    assert any("healthcare word(s)" in line and "patient" in line for line in result.evidence)
    assert "Strong match" in result.reasoning
