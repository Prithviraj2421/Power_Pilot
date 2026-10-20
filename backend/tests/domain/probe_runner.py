"""Run the domain probes through the real pipeline stages and report accuracy (used by the test and by hand)."""

from __future__ import annotations

import logging

from app.intelligence.domain_classifier import DomainClassifier
from app.intelligence.entity_detector import EntityDetector
from app.intelligence.schema.schema_analyzer import SchemaAnalyzer

from tests.domain.domain_probes import NEGATIVES, PROBES, frame_for


def classify(columns: list[str], name: str = "probe.csv") -> tuple[str, float, list[tuple[str, float]]]:
    df = frame_for(columns)
    profile = SchemaAnalyzer().analyze(df, dataset_name=name)
    EntityDetector().detect(profile, df)
    DomainClassifier().classify(profile)
    ranked = [(r.domain.value, round(r.confidence, 2)) for r in profile.candidate_domains[:3]]
    return profile.detected_domain.value, profile.domain_confidence, ranked


def run() -> dict:
    logging.disable(logging.INFO)
    rows = []
    for name, truth, columns in [*PROBES, *NEGATIVES]:
        got, confidence, ranked = classify(columns, f"{name}.csv")
        rows.append({"probe": name, "truth": truth, "got": got, "confidence": confidence, "ranked": ranked})
    business = [r for r in rows if r["truth"] != "unknown"]
    negatives = [r for r in rows if r["truth"] == "unknown"]
    return {
        "rows": rows,
        "business_accuracy": sum(r["got"] == r["truth"] for r in business) / len(business),
        "business_wrong": sum(r["got"] not in (r["truth"], "unknown") for r in business),
        "business_unknown": sum(r["got"] == "unknown" for r in business),
        "negative_accuracy": sum(r["got"] == "unknown" for r in negatives) / len(negatives),
    }


if __name__ == "__main__":
    result = run()
    for r in result["rows"]:
        flag = "ok " if r["got"] == r["truth"] else "-- "
        print(f"{flag}{r['probe']:26} truth={r['truth']:10} got={r['got']:10} {r['confidence']:.2f} {r['ranked']}")
    print({k: round(v, 3) for k, v in result.items() if k != "rows"})
