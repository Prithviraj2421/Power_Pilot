"""Asking instead of guessing: the ambiguity rule, the questions it produces, and what a person's answers do."""

from __future__ import annotations

import sqlite3
from types import SimpleNamespace

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.common.enums import DatasetDomain, PhysicalType, SemanticType
from app.datasets.store import DatasetStore
from app.intelligence.ambiguity import Candidate, build_questions, is_ambiguous
from app.intelligence.domain_classifier import DomainClassifier
from app.intelligence.entity_detector import EntityDetector
from app.intelligence.overrides import OverrideError, apply_column_overrides, apply_domain_override, validate_overrides
from app.models.column_profile import ColumnProfile
from app.models.dataset_profile import DatasetProfile
from app.models.detected_entity import DetectedEntity
from app.models.domain_detection_result import DomainDetectionResult
from app.models.entity_detection_result import EntityDetectionResult
from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline


def cands(*scores: float) -> list[Candidate]:
    return [Candidate(f"c{i}", s) for i, s in enumerate(scores)]


# --- the rule ---------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("scores", "ambiguous"),
    [
        ((0.9, 0.4), False),  # firm and clear
        ((0.5, 0.2), True),  # best below the 0.6 threshold
        ((0.59, 0.1), True),
        ((0.6, 0.1), False),  # exactly the threshold is enough
        ((0.9, 0.8), True),  # close call: margin 0.10 < 0.15
        ((0.9, 0.76), True),  # margin 0.14
        ((0.9, 0.75), False),  # margin exactly 0.15 is not close
        ((0.7, 0.7), True),  # tie
        ((0.2, 0.1), False),  # below the floor: nothing matched, nothing to ask
        ((0.3, 0.1), True),  # plausible but weak
        ((0.9, 0.2), False),  # a runner-up below the floor is not a rival
        ((0.8,), False),
        ((0.4,), True),
        ((), False),
    ],
)
def test_the_ambiguity_rule(scores, ambiguous) -> None:
    assert is_ambiguous(cands(*scores)) is ambiguous


def test_the_rule_does_not_depend_on_the_order_candidates_arrive_in() -> None:
    assert is_ambiguous(list(reversed(cands(0.9, 0.8)))) and not is_ambiguous(list(reversed(cands(0.9, 0.4))))


def test_the_thresholds_are_parameters() -> None:
    assert not is_ambiguous(cands(0.5, 0.1), threshold=0.4)
    assert is_ambiguous(cands(0.9, 0.6), margin=0.4)
    assert is_ambiguous(cands(0.2, 0.1), floor=0.1)


# --- entity detector keeps two candidates and flags the unsure ones ----------------------------------------


class _Fixed:
    def __init__(self, kind: SemanticType, score: float) -> None:
        self.kind, self.score = kind, score

    def detect(self, column, series=None):
        return EntityDetectionResult(self.kind, self.score, "stub")


def column(name: str = "amt") -> ColumnProfile:
    return ColumnProfile(name, PhysicalType.FLOAT, False, False, False, 0, 10, sample_values=[1.5, 2.5, 3.5])


def detect_with(scores: dict[SemanticType, float]) -> ColumnProfile:
    detector = EntityDetector()
    detector._detectors = [_Fixed(k, v) for k, v in scores.items()]
    profile = DatasetProfile("t.csv", 10, 1, columns=[column()])
    detector.detect(profile, None)
    return profile.columns[0]


def test_a_clear_winner_is_not_ambiguous_and_keeps_its_runner_up() -> None:
    col = detect_with({SemanticType.REVENUE: 0.9, SemanticType.COST: 0.4})
    assert col.semantic_type is SemanticType.REVENUE and not col.ambiguous
    assert [c["type"] for c in col.candidates] == ["revenue", "cost"] and col.candidates[0]["confidence"] == 0.9


def test_a_close_call_is_ambiguous() -> None:
    col = detect_with({SemanticType.REVENUE: 0.8, SemanticType.COST: 0.72, SemanticType.PROFIT: 0.3})
    assert col.ambiguous and [c["type"] for c in col.candidates] == ["revenue", "cost"]  # only the top two are kept


def test_a_weak_winner_is_ambiguous_but_still_used() -> None:
    col = detect_with({SemanticType.REVENUE: 0.5})
    assert col.semantic_type is SemanticType.REVENUE and col.ambiguous  # PowerPilot still guesses, and says it is unsure


def test_a_column_nothing_matches_is_unknown_and_nothing_to_ask() -> None:
    col = detect_with({SemanticType.REVENUE: 0.2, SemanticType.COST: 0.1})
    assert col.semantic_type is SemanticType.UNKNOWN and not col.ambiguous


def test_duplicate_readings_of_one_type_are_not_two_candidates() -> None:
    detector = EntityDetector()
    detector._detectors = [_Fixed(SemanticType.REVENUE, 0.7), _Fixed(SemanticType.REVENUE, 0.65)]
    profile = DatasetProfile("t.csv", 10, 1, columns=[column()])
    detector.detect(profile, None)
    assert len(profile.columns[0].candidates) == 1 and not profile.columns[0].ambiguous


# --- domain classifier ---------------------------------------------------------------------------------------


def classify_with(scores: dict[DatasetDomain, float]) -> DatasetProfile:
    classifier = DomainClassifier()
    classifier._classifiers = [SimpleNamespace(classify=lambda p, d=d, s=s: DomainDetectionResult(d, s)) for d, s in scores.items()]
    profile = DatasetProfile("t.csv", 10, 1)
    classifier.classify(profile)
    return profile


def test_a_domain_with_a_clear_lead_is_not_ambiguous() -> None:
    profile = classify_with({DatasetDomain.RETAIL: 0.9, DatasetDomain.FINANCE: 0.3})
    assert profile.detected_domain is DatasetDomain.RETAIL and not profile.domain_ambiguous


@pytest.mark.parametrize(
    "scores",
    [{DatasetDomain.RETAIL: 0.9, DatasetDomain.MARKETING: 0.82}, {DatasetDomain.RETAIL: 0.55, DatasetDomain.FINANCE: 0.1}],
)
def test_a_close_or_weak_domain_is_ambiguous(scores) -> None:
    assert classify_with(scores).domain_ambiguous


def test_a_domain_nothing_resembles_is_unknown_without_a_question() -> None:
    profile = classify_with({DatasetDomain.RETAIL: 0.15, DatasetDomain.FINANCE: 0.1})
    assert profile.detected_domain is DatasetDomain.UNKNOWN and not profile.domain_ambiguous


def test_a_plausible_but_sub_threshold_domain_is_unknown_and_asked_about() -> None:
    profile = classify_with({DatasetDomain.HR: 0.4, DatasetDomain.FINANCE: 0.1})
    assert profile.detected_domain is DatasetDomain.UNKNOWN and profile.domain_ambiguous


# --- the questions --------------------------------------------------------------------------------------------


def asked_profile() -> DatasetProfile:
    def col(name, semantic, cands_, ambiguous=True, confirmed=False):
        c = column(name)
        c.semantic_type, c.candidates, c.ambiguous, c.confirmed = semantic, cands_, ambiguous, confirmed
        return c

    def pair(a, sa, b, sb):
        return [{"type": a, "confidence": sa}, {"type": b, "confidence": sb}]

    return DatasetProfile(
        "t.csv", 10, 6,
        columns=[
            col("region_code", SemanticType.REGION, pair("region", 0.5, "identifier", 0.45)),
            col("amt", SemanticType.REVENUE, pair("revenue", 0.55, "cost", 0.5)),
            col("units", SemanticType.QUANTITY, pair("quantity", 0.5, "cost", 0.3)),
            col("sure", SemanticType.REVENUE, pair("revenue", 0.9, "cost", 0.1), ambiguous=False),
            col("said", SemanticType.COST, pair("cost", 1.0, "revenue", 0.0), confirmed=True),
        ],
    )


def test_questions_put_money_first_then_narrowest_margin_and_skip_the_sure_and_the_confirmed() -> None:
    result = build_questions(asked_profile())
    assert [q.column for q in result.questions] == ["amt", "units", "region_code"]
    assert result.ambiguous_total == 3


def test_a_question_offers_the_two_candidates_a_neither_and_a_hint_of_the_data() -> None:
    (first, *_), = (build_questions(asked_profile()).questions,)
    assert first.prompt == "Is `amt` revenue or cost?"
    assert [o.value for o in first.options] == ["revenue", "cost", "unknown"] and first.current == "revenue"
    assert first.examples == ("1.5", "2.5", "3.5") and first.to_dict()["options"][0] == {"value": "revenue", "label": "Revenue", "score": 0.55}


def test_only_a_handful_are_shown_but_the_total_is_kept() -> None:
    profile = asked_profile()
    result = build_questions(profile, max_questions=2)
    assert len(result.questions) == 2 and result.ambiguous_total == 3


def test_the_domain_question_comes_first() -> None:
    profile = asked_profile()
    profile.candidate_domains = [DomainDetectionResult(DatasetDomain.RETAIL, 0.5), DomainDetectionResult(DatasetDomain.FINANCE, 0.4)]
    profile.detected_domain, profile.domain_ambiguous = DatasetDomain.UNKNOWN, True
    first = build_questions(profile).questions[0]
    assert first.kind == "domain" and [o.value for o in first.options] == ["retail", "finance", "unknown"]
    profile.domain_confirmed = True
    assert all(q.kind == "column" for q in build_questions(profile).questions)


# --- overrides --------------------------------------------------------------------------------------------------


def test_overrides_are_validated_with_every_problem_named() -> None:
    with pytest.raises(OverrideError) as error:
        validate_overrides(["a", "b"], {"zzz": "revenue", "a": "bogus"}, "weather")
    message = str(error.value)
    assert "no column 'zzz'" in message and "'bogus' is not a column type" in message and "'weather' is not a domain" in message
    assert validate_overrides(["a"], {"a": " Revenue "}, "Retail") == ({"a": "revenue"}, "retail")
    assert validate_overrides(["a"], None, None) == ({}, None)


def test_applying_overrides_replaces_the_reading_and_the_entity() -> None:
    profile = DatasetProfile("t.csv", 10, 2, columns=[column("amt"), column("flag")])
    profile.columns[0].ambiguous = True
    entities = [DetectedEntity("amt", "revenue", 0.5, "guess"), DetectedEntity("flag", "cost", 0.4, "guess")]
    apply_column_overrides(profile, entities, {"amt": "cost", "flag": "unknown"})

    amt, flag = profile.columns
    assert amt.semantic_type is SemanticType.COST and amt.confidence == 1.0 and amt.confirmed and not amt.ambiguous
    assert [(e.column_name, e.entity_type, e.confidence) for e in entities] == [("amt", "cost", 1.0)]  # unknown removes the entity
    assert flag.semantic_type is SemanticType.UNKNOWN and flag.confirmed
    apply_column_overrides(profile, entities, {"gone": "revenue"})  # a column cleaning dropped is skipped, not an error


def test_confirming_an_identifier_marks_it_as_one() -> None:
    profile = DatasetProfile("t.csv", 10, 1, columns=[column("code")])
    apply_column_overrides(profile, [], {"code": "identifier"})
    assert profile.columns[0].identifier


def test_a_domain_override_wins_and_is_never_asked_again() -> None:
    profile = DatasetProfile("t.csv", 10, 1, domain_ambiguous=True)
    apply_domain_override(profile, "healthcare")
    assert (profile.detected_domain, profile.domain_confidence, profile.domain_confirmed, profile.domain_ambiguous) == (DatasetDomain.HEALTHCARE, 1.0, True, False)
    apply_domain_override(profile, "unknown")
    assert profile.detected_domain is DatasetDomain.UNKNOWN and profile.domain_confidence == 0.0
    apply_domain_override(profile, None)  # nothing to apply
    assert profile.detected_domain is DatasetDomain.UNKNOWN


def earnings_frame() -> pd.DataFrame:
    return pd.DataFrame(
        {"order_date": pd.date_range("2024-01-01", periods=30).strftime("%Y-%m-%d"), "earnings": [float(v) for v in (np.random.default_rng(0).integers(-12, 40, 30) * 12.5 + 0.5)], "region": ["N", "S", "E"] * 10}
    )


def test_the_pipeline_uses_the_answers_from_stage_three_on() -> None:
    pipeline = PowerPilotIntelligencePipeline()
    plain = pipeline.run_pipeline(earnings_frame(), dataset_name="s.csv")
    answered = pipeline.run_pipeline(earnings_frame(), dataset_name="s.csv", column_overrides={"earnings": "cost"}, domain_override="finance")

    earnings = {c.name: c for c in answered.dataset_profile.columns}["earnings"]
    assert earnings.semantic_type is SemanticType.COST and earnings.confirmed and earnings.confidence == 1.0
    assert {e.column_name: e.entity_type for e in answered.detected_entities}["earnings"] == "cost"
    assert answered.dataset_profile.detected_domain is DatasetDomain.FINANCE and answered.dataset_profile.domain_confirmed
    assert "earnings" not in [q["column"] for q in answered.confirmation_questions]
    assert {c.name: c for c in plain.dataset_profile.columns}["earnings"].semantic_type is not SemanticType.COST


# --- registry persistence --------------------------------------------------------------------------------------------


def test_overrides_are_stored_in_the_registry_and_survive_a_restart(tmp_path) -> None:
    store = DatasetStore(tmp_path / "r.sqlite3", tmp_path / "d")
    record = store.insert(filename="a.csv", payload=b"x\n1\n", original_rows=1, total_rows=1, total_columns=1, detected_domain="unknown",
                          domain_confidence=0.0, quality_grade="A", quality_score=100.0, quality_issues_count=0)
    assert record.column_overrides == {} and record.domain_override is None

    store.set_overrides(record.dataset_id, {"earnings": "cost"}, "finance")
    reopened = DatasetStore(tmp_path / "r.sqlite3", tmp_path / "d").get(record.dataset_id)
    assert reopened.column_overrides == {"earnings": "cost"} and reopened.domain_override == "finance"
    assert reopened.to_dict()["confirmed_columns"] == {"earnings": "cost"} and reopened.to_dict()["confirmed_domain"] == "finance"


def test_an_older_registry_without_the_column_is_upgraded(tmp_path) -> None:
    path = tmp_path / "old.sqlite3"
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE datasets (dataset_id TEXT PRIMARY KEY, filename TEXT NOT NULL, stored_path TEXT NOT NULL, size_bytes INTEGER NOT NULL,"
                   " content_sha256 TEXT NOT NULL, original_rows INTEGER NOT NULL, total_rows INTEGER NOT NULL, total_columns INTEGER NOT NULL,"
                   " detected_domain TEXT NOT NULL, domain_confidence REAL NOT NULL, quality_grade TEXT NOT NULL, quality_score REAL NOT NULL,"
                   " quality_issues_count INTEGER NOT NULL, created_at TEXT NOT NULL, last_accessed_at TEXT NOT NULL)")
    store = DatasetStore(path, tmp_path / "d")
    record = store.insert(filename="a.csv", payload=b"x\n1\n", original_rows=1, total_rows=1, total_columns=1, detected_domain="unknown",
                          domain_confidence=0.0, quality_grade="A", quality_score=100.0, quality_issues_count=0)
    store.set_overrides(record.dataset_id, {"a": "revenue"}, None)
    assert store.get(record.dataset_id).column_overrides == {"a": "revenue"}


# --- the endpoint -----------------------------------------------------------------------------------------------------


def upload(client: TestClient, frame: pd.DataFrame, name: str) -> dict:
    csv = frame.to_csv(index=False).encode()
    response = client.post("/api/v1/datasets", files={"file": (name, csv, "text/csv")})
    assert response.status_code == 201, response.text
    return response.json()


def questions_of(body: dict) -> list[str]:
    return [q["column"] for q in body["result"]["confirmation_questions"] if q["kind"] == "column"]


def unsure_frame(seed: int) -> pd.DataFrame:
    """A column whose name fits two readings (`earnings`: revenue or profit), unique per test so the registry's dedup does not reuse an old dataset."""
    frame = earnings_frame()
    frame["earnings"] = frame["earnings"] + seed
    return frame


def test_upload_reports_what_it_is_unsure_about(client: TestClient) -> None:
    body = upload(client, unsure_frame(1), "unsure_one.csv")
    assert "earnings" in questions_of(body)
    question = next(q for q in body["result"]["confirmation_questions"] if q["column"] == "earnings")
    assert question["prompt"].startswith("Is `earnings`") and question["options"][-1]["value"] == "unknown"
    assert body["result"]["ambiguous_total"] >= 1


def test_confirming_changes_the_analysis_and_stops_the_question(client: TestClient) -> None:
    dataset_id = upload(client, unsure_frame(2), "unsure_two.csv")["dataset"]["dataset_id"]

    response = client.post(f"/api/v1/datasets/{dataset_id}/confirm", json={"column_overrides": {"earnings": "cost"}, "domain_override": "finance"})

    assert response.status_code == 200, response.text
    body = response.json()
    columns = {c["name"]: c for c in body["result"]["dataset_profile"]["columns"]}
    assert columns["earnings"]["semantic_type"] == "cost" and columns["earnings"]["confirmed"] is True
    assert "earnings" not in questions_of(body)
    assert body["result"]["dataset_profile"]["detected_domain"] == "finance"
    assert body["dataset"]["confirmed_columns"] == {"earnings": "cost"} and body["dataset"]["confirmed_domain"] == "finance"
    assert body["result"]["dataset_profile"]["domain_confirmed"] is True


def test_the_answers_outlive_the_cache(client: TestClient) -> None:
    from app.datasets.service import get_dataset_service

    dataset_id = upload(client, unsure_frame(3), "unsure_three.csv")["dataset"]["dataset_id"]
    client.post(f"/api/v1/datasets/{dataset_id}/confirm", json={"column_overrides": {"earnings": "profit"}})
    service = get_dataset_service()

    service._cache.invalidate(dataset_id)  # a cold cache recomputes from the stored file and the stored answers
    again = client.get(f"/api/v1/datasets/{dataset_id}/result").json()

    assert {c["name"]: c for c in again["result"]["dataset_profile"]["columns"]}["earnings"]["semantic_type"] == "profit"


def test_confirming_drops_the_stale_cached_analysis(client: TestClient) -> None:
    from app.datasets.service import get_dataset_service

    dataset_id = upload(client, unsure_frame(4), "unsure_four.csv")["dataset"]["dataset_id"]
    service = get_dataset_service()
    before = service.get_analysis(dataset_id).result
    client.post(f"/api/v1/datasets/{dataset_id}/confirm", json={"column_overrides": {"earnings": "cost"}})
    after = service.get_analysis(dataset_id).result

    assert after is not before
    assert {c.name: c for c in after.dataset_profile.columns}["earnings"].semantic_type is SemanticType.COST


def test_later_answers_merge_with_earlier_ones_and_a_new_answer_replaces_the_old(client: TestClient) -> None:
    dataset_id = upload(client, unsure_frame(5), "unsure_five.csv")["dataset"]["dataset_id"]
    client.post(f"/api/v1/datasets/{dataset_id}/confirm", json={"column_overrides": {"earnings": "cost"}})
    body = client.post(f"/api/v1/datasets/{dataset_id}/confirm", json={"column_overrides": {"region": "region"}}).json()
    assert body["dataset"]["confirmed_columns"] == {"earnings": "cost", "region": "region"}
    body = client.post(f"/api/v1/datasets/{dataset_id}/confirm", json={"column_overrides": {"earnings": "revenue"}}).json()
    assert body["dataset"]["confirmed_columns"] == {"earnings": "revenue", "region": "region"}


@pytest.mark.parametrize(
    ("payload", "message"),
    [
        ({"column_overrides": {"nope": "revenue"}}, "no column 'nope'"),
        ({"column_overrides": {"earnings": "banana"}}, "not a column type"),
        ({"domain_override": "weather"}, "not a domain"),
        ({}, "Nothing to confirm"),
    ],
)
def test_bad_answers_are_refused_with_the_reason(client: TestClient, payload, message) -> None:
    dataset_id = upload(client, unsure_frame(6), "unsure_six.csv")["dataset"]["dataset_id"]
    response = client.post(f"/api/v1/datasets/{dataset_id}/confirm", json=payload)
    assert response.status_code == 400 and message in response.json()["detail"]


def test_the_endpoint_rejects_unknown_fields_and_unknown_datasets(client: TestClient) -> None:
    dataset_id = upload(client, unsure_frame(7), "unsure_seven.csv")["dataset"]["dataset_id"]
    assert client.post(f"/api/v1/datasets/{dataset_id}/confirm", json={"column_overrides": {"earnings": "cost"}, "dax": "1"}).status_code == 422
    assert client.post("/api/v1/datasets/does-not-exist/confirm", json={"domain_override": "retail"}).status_code == 404


def test_refused_answers_change_nothing(client: TestClient) -> None:
    dataset_id = upload(client, unsure_frame(8), "unsure_eight.csv")["dataset"]["dataset_id"]
    client.post(f"/api/v1/datasets/{dataset_id}/confirm", json={"column_overrides": {"earnings": "banana"}})
    assert client.get(f"/api/v1/datasets/{dataset_id}").json()["dataset"]["confirmed_columns"] == {}


def test_a_runner_up_below_the_floor_is_never_a_rival_whatever_the_margin() -> None:
    assert not is_ambiguous(cands(0.4, 0.2), threshold=0.3, margin=0.5, floor=0.25)
    assert is_ambiguous(cands(0.4, 0.3), threshold=0.3, margin=0.5, floor=0.25)
