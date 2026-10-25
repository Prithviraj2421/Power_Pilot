"""Progress events from the pipeline: order, facts that match the result, no effect when nobody listens, and Stage 1 reuse."""

from __future__ import annotations

import re
from pathlib import Path

import numpy as np
import pandas as pd

from app.pipeline import intelligence_pipeline
from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline
from app.pipeline.stage_events import STAGE_LABELS, StageEvent


def shop_frame(rows: int = 60) -> pd.DataFrame:
    rng = np.random.default_rng(3)
    return pd.DataFrame(
        {
            "invoice_no": [1000 + i for i in range(rows)],
            "order_date": pd.date_range("2024-01-01", periods=rows, freq="D").strftime("%Y-%m-%d"),
            "customer_id": [i % 9 for i in range(rows)],
            "product": [["Tea", "Rice", "Oil", "Soap"][i % 4] for i in range(rows)],
            "amount": [round(float(v), 2) for v in rng.uniform(50, 400, rows)],
            "quantity": [1 + i % 5 for i in range(rows)],
        }
    )


def run(**kwargs):
    events: list[StageEvent] = []
    execution = PowerPilotIntelligencePipeline().execute(shop_frame(), dataset_name="shop.csv", on_stage=events.append, **kwargs)
    return execution, events


def test_each_stage_reports_running_then_done_in_order() -> None:
    _, events = run()

    assert [(e.stage, e.status) for e in events] == [(n, s) for n in range(1, 13) for s in ("running", "done")]
    assert all(e.label == STAGE_LABELS[e.stage - 1] for e in events)
    assert all(e.duration_ms is not None and e.duration_ms >= 0 for e in events if e.status == "done")
    assert all(e.duration_ms is None for e in events if e.status == "running")


def test_the_stage_labels_are_the_pipelines_own_comments() -> None:
    source = Path(intelligence_pipeline.__file__).read_text(encoding="utf-8")
    commented = [re.split(r"\s*[(.]", rest.strip())[0].strip() for _, rest in re.findall(r"#\s*Stage\s+(\d+):\s*(.+)", source)]
    assert list(STAGE_LABELS[: len(commented)]) == commented
    assert STAGE_LABELS[-1] == "Assemble the result"


def test_the_facts_are_what_the_result_says() -> None:
    execution, events = run()
    result = execution.result
    done = {e.stage: e for e in events if e.status == "done"}
    value = lambda stage, label: next(f["value"] for f in done[stage].facts if f["label"] == label)  # noqa: E731

    assert value(2, "Columns typed") == len(result.dataset_profile.columns)
    assert value(1, "Issues found") == result.quality_report.total_issues_count
    assert value(5, "KPIs verified") == len(result.kpi_report.all_kpis)
    assert value(5, "KPIs rejected") == len(result.kpi_report.rejected_kpis)
    assert value(8, "Findings kept") == len(result.insight_report.insights)
    domain = next(f for f in done[4].facts if f["label"] == "Domain")
    assert domain["text"] == result.dataset_profile.detected_domain.value
    assert abs(domain["value"] - result.dataset_profile.domain_confidence) < 1e-9


def test_stage_three_lists_the_typed_columns_for_the_view_to_draw() -> None:
    execution, events = run()
    columns = next(e for e in events if e.stage == 3 and e.status == "done").extra["columns"]
    by_name = {c["name"]: c["role"] for c in columns}
    profile = {c.name: c.semantic_type.value for c in execution.result.dataset_profile.columns}
    assert by_name and all(profile[name] == role and role != "unknown" for name, role in by_name.items())


def test_a_summary_sentence_goes_with_every_finished_stage() -> None:
    _, events = run()
    assert all(e.summary for e in events if e.status == "done")


def test_listening_changes_nothing_about_the_result() -> None:
    frame = shop_frame()
    pipeline = PowerPilotIntelligencePipeline()
    plain = pipeline.execute(frame, dataset_name="shop.csv").result
    listened = pipeline.execute(frame, dataset_name="shop.csv", on_stage=lambda event: None).result
    assert plain == listened


def test_a_rerun_can_keep_stage_one_and_says_so() -> None:
    frame = shop_frame()
    pipeline = PowerPilotIntelligencePipeline()
    first = pipeline.execute(frame, dataset_name="shop.csv")

    events: list[StageEvent] = []
    again = pipeline.execute(
        frame,
        dataset_name="shop.csv",
        on_stage=events.append,
        reuse_cleaning=(first.result.quality_report, first.result.preparation_report, first.cleaned_dataframe),
    )

    stage_one = [e for e in events if e.stage == 1]
    assert [e.status for e in stage_one] == ["skipped"]
    assert [(e.stage, e.status) for e in events if e.stage > 1] == [(n, s) for n in range(2, 13) for s in ("running", "done")]
    assert again.result == first.result  # nothing but the cleaning was reused, so nothing differs
