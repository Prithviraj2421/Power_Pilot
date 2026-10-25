"""The streaming upload and confirm endpoints: the same results as the plain ones, with the pipeline's progress on the way."""

from __future__ import annotations

import json

import numpy as np
import pandas as pd
from fastapi.testclient import TestClient


def parse_sse(text: str) -> list[tuple[str, dict]]:
    frames = []
    for block in text.strip().split("\n\n"):
        lines = block.splitlines()
        name = next(line[len("event: "):] for line in lines if line.startswith("event: "))
        data = next(line[len("data: "):] for line in lines if line.startswith("data: "))
        frames.append((name, json.loads(data)))
    return frames


def csv_of(frame: pd.DataFrame) -> bytes:
    return frame.to_csv(index=False).encode()


def unsure_frame(seed: int) -> pd.DataFrame:
    """`earnings` fits two readings, so the analysis asks about it. Unique per test, so the registry does not reuse an older upload."""
    return pd.DataFrame(
        {
            "order_date": pd.date_range("2024-01-01", periods=30).strftime("%Y-%m-%d"),
            "earnings": [float(v) + seed for v in (np.random.default_rng(0).integers(-12, 40, 30) * 12.5 + 0.5)],
            "region": ["N", "S", "E"] * 10,
        }
    )


def stream_upload(client: TestClient, payload: bytes, name: str):
    return client.post("/api/v1/datasets/stream", files={"file": (name, payload, "text/csv")})


def test_the_upload_stream_reports_every_stage_then_the_same_payload_as_the_plain_endpoint(client: TestClient) -> None:
    payload = csv_of(unsure_frame(101))
    response = stream_upload(client, payload, "stream_one.csv")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    frames = parse_sse(response.text)
    assert [name for name, _ in frames[:-1]] == ["stage"] * (len(frames) - 1)
    stages = [(d["stage"], d["status"]) for name, d in frames if name == "stage"]
    assert stages == [(n, s) for n in range(1, 13) for s in ("running", "done")]

    name, done = frames[-1]
    assert name == "done" and done["reused"] is False and done["status"] == "success"
    plain = client.get(f"/api/v1/datasets/{done['dataset']['dataset_id']}/result").json()
    assert done["result"]["dataset_profile"] == plain["result"]["dataset_profile"]
    assert done["result"]["kpi_report"]["primary_kpis"] == plain["result"]["kpi_report"]["primary_kpis"]


def test_identical_content_is_one_done_frame_marked_reused(client: TestClient) -> None:
    payload = csv_of(unsure_frame(102))
    first = parse_sse(stream_upload(client, payload, "stream_two.csv").text)
    again = parse_sse(stream_upload(client, payload, "stream_two.csv").text)

    assert [name for name, _ in again] == ["done"]
    assert again[0][1]["reused"] is True
    assert again[0][1]["dataset"]["dataset_id"] == first[-1][1]["dataset"]["dataset_id"]


def test_a_file_that_cannot_be_read_fails_before_the_stream_starts(client: TestClient) -> None:
    response = client.post("/api/v1/datasets/stream", files={"file": ("document.pdf", b"not a dataset", "application/pdf")})
    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/json")


def test_a_failure_inside_the_run_ends_the_stream_with_an_error_frame(client: TestClient, monkeypatch) -> None:
    from app.datasets.service import get_dataset_service

    service = get_dataset_service()

    def boom(*args, **kwargs):
        raise RuntimeError("secret internal detail /srv/x")

    monkeypatch.setattr(service._pipeline, "execute", boom)
    frames = parse_sse(stream_upload(client, csv_of(unsure_frame(103)), "stream_three.csv").text)

    assert [name for name, _ in frames] == ["error"]
    assert "secret" not in json.dumps(frames[0][1]) and "/srv" not in json.dumps(frames[0][1])
    assert frames[0][1]["message"]


def test_the_confirm_stream_keeps_stage_one_and_matches_a_full_rerun(client: TestClient) -> None:
    from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline

    frame = unsure_frame(104)
    body = {"column_overrides": {"earnings": "cost"}, "domain_override": "finance"}
    done = parse_sse(stream_upload(client, csv_of(frame), "stream_confirm.csv").text)[-1][1]
    dataset_id = done["dataset"]["dataset_id"]

    frames = parse_sse(client.post(f"/api/v1/datasets/{dataset_id}/confirm/stream", json=body).text)

    stage_one = [d for name, d in frames if name == "stage" and d["stage"] == 1]
    assert [d["status"] for d in stage_one] == ["skipped"]
    assert [(d["stage"], d["status"]) for name, d in frames if name == "stage" and d["stage"] > 1] == [(n, s) for n in range(2, 13) for s in ("running", "done")]

    streamed = frames[-1][1]
    assert frames[-1][0] == "done" and streamed["dataset"]["confirmed_columns"] == {"earnings": "cost"}
    columns = {c["name"]: c for c in streamed["result"]["dataset_profile"]["columns"]}
    assert columns["earnings"]["semantic_type"] == "cost" and columns["earnings"]["confirmed"] is True
    assert streamed["result"]["dataset_profile"]["detected_domain"] == "finance"

    # keeping Stage 1 must not change anything: the same answers through a full re-run on the same data give the same analysis
    full = PowerPilotIntelligencePipeline().run_pipeline(
        pd.read_csv(pd.io.common.BytesIO(csv_of(frame))), dataset_name="stream_confirm.csv", column_overrides=body["column_overrides"], domain_override="finance"
    )
    summary = lambda kpis: [(k["name"], k["computed_value"], k["verified"], k["value_kind"]) for k in kpis]  # noqa: E731
    assert summary(streamed["result"]["kpi_report"]["all_kpis"]) == [(k.name, k.computed_value, k.verified, k.value_kind) for k in full.kpi_report.all_kpis]
    assert streamed["result"]["quality_report"]["grade"] == full.quality_report.grade.value
    assert streamed["result"]["quality_report"]["total_issues_count"] == full.quality_report.total_issues_count


def test_confirming_a_missing_dataset_is_a_404_not_a_stream(client: TestClient) -> None:
    response = client.post("/api/v1/datasets/no-such-id/confirm/stream", json={"domain_override": "finance"})
    assert response.status_code == 404


def test_a_wrong_answer_in_the_confirm_stream_is_an_error_frame(client: TestClient) -> None:
    done = parse_sse(stream_upload(client, csv_of(unsure_frame(106)), "stream_bad.csv").text)[-1][1]
    response = client.post(f"/api/v1/datasets/{done['dataset']['dataset_id']}/confirm/stream", json={"column_overrides": {"no_such_column": "cost"}})
    frames = parse_sse(response.text)
    assert frames[-1][0] == "error" and "no_such_column" in frames[-1][1]["message"]
