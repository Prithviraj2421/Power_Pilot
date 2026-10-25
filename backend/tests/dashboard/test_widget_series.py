"""The values behind a recommended chart are computed from the data, the way the measure allows, and refused when they cannot be."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.intelligence.dashboard.series import build_series
from app.models.dashboard_models import WidgetConfig
from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline


def shop_frame() -> pd.DataFrame:
    rng = np.random.default_rng(11)
    rows = 120
    dates = pd.date_range("2024-01-01", periods=rows, freq="D")
    products = ["Tea", "Rice", "Oil", "Soap", "Salt"]
    frame = pd.DataFrame(
        {
            "invoice_no": [5000 + i for i in range(rows)],
            "order_date": dates.strftime("%Y-%m-%d"),
            "customer_id": [i % 17 for i in range(rows)],
            "product": [products[i % 5] for i in range(rows)],
            "unit_price": [round(float(v), 2) for v in rng.uniform(20, 90, rows)],
            "quantity": rng.integers(1, 6, rows),
            "stock_on_hand": rng.integers(50, 400, rows),
        }
    )
    frame["amount"] = (frame["unit_price"] * frame["quantity"]).round(2)
    return frame


@pytest.fixture(scope="module")
def run():
    frame = shop_frame()
    result = PowerPilotIntelligencePipeline().execute(frame, dataset_name="shop.csv")
    return result.result.dataset_profile, result.cleaned_dataframe


def widget(metric, dimension, chart="bar") -> WidgetConfig:
    return WidgetConfig(widget_id="w", title="t", widget_type=f"{chart.upper()}_CHART", metric_column=metric, dimension_column=dimension, chart_type=chart)


def test_an_additive_measure_is_summed_per_category_and_matches_pandas(run) -> None:
    profile, df = run
    series = build_series(widget("amount", "product"), profile, df)

    assert series["status"] == "ok" and series["aggregate"] == "sum"
    expected = df.groupby("product")["amount"].sum().sort_values(ascending=False)
    assert [(p["label"], round(p["value"], 6)) for p in series["points"]] == [(k, round(float(v), 6)) for k, v in expected.items()]
    assert series["rows_used"] == len(df) and series["rows_total"] == len(df)
    assert "Sum of amount by product" == series["aggregate_text"]
    assert series["value_kind"] == "money"


def test_a_per_item_measure_is_averaged_never_summed(run) -> None:
    profile, df = run
    series = build_series(widget("unit_price", "product"), profile, df)

    assert series["status"] == "ok" and series["aggregate"] == "mean"
    assert series["value_kind"] == "money"  # a price is still an amount of money, just never summed
    expected = df.groupby("product")["unit_price"].mean()
    assert {p["label"]: round(p["value"], 6) for p in series["points"]} == {k: round(float(v), 6) for k, v in expected.items()}


def test_a_date_dimension_is_grouped_by_month_in_order(run) -> None:
    profile, df = run
    series = build_series(widget("amount", "order_date", "line"), profile, df)

    assert series["grain"] == "month" and series["aggregate_text"].endswith("(by month)")
    labels = [p["label"] for p in series["points"]]
    assert labels == sorted(labels) and labels[0] == "2024-01"
    expected = df.assign(m=pd.to_datetime(df["order_date"]).dt.to_period("M").astype(str)).groupby("m")["amount"].sum()
    assert {p["label"]: round(p["value"], 6) for p in series["points"]} == {k: round(float(v), 6) for k, v in expected.items()}


def test_a_level_over_time_takes_the_latest_value_not_the_sum(run) -> None:
    profile, df = run
    series = build_series(widget("stock_on_hand", "product"), profile, df)

    assert series["status"] == "ok" and series["aggregate"] == "last"
    latest = df.assign(d=pd.to_datetime(df["order_date"])).sort_values("d").groupby("product")["stock_on_hand"].last()
    assert {p["label"]: p["value"] for p in series["points"]} == {k: float(v) for k, v in latest.items()}


def test_an_identifier_is_counted_never_added_or_averaged(run) -> None:
    profile, df = run
    series = build_series(widget("customer_id", "product"), profile, df)

    assert series["status"] == "ok" and series["aggregate"] == "distinct"
    assert series["aggregate_text"] == "Number of different customer_id by product" and series["value_kind"] == "count"
    expected = df.groupby("product")["customer_id"].nunique()
    assert {p["label"]: p["value"] for p in series["points"]} == {k: float(v) for k, v in expected.items()}


def test_a_text_column_is_counted_too(run) -> None:
    profile, df = run
    series = build_series(widget("product", "customer_id"), profile, df)
    assert series["status"] == "ok" and series["aggregate"] == "distinct"


def test_a_level_over_time_without_a_date_is_refused_not_summed(run) -> None:
    profile, df = run
    no_dates = df.drop(columns=["order_date"])
    narrowed = type(profile)(**{**profile.__dict__, "columns": [c for c in profile.columns if c.name != "order_date"]})
    series = build_series(widget("stock_on_hand", "product"), narrowed, no_dates)
    assert series["status"] == "refused" and "date" in series["reason"] and "points" not in series


def test_a_missing_column_or_role_is_unavailable_not_invented(run) -> None:
    profile, df = run
    assert build_series(widget("no_such_column", "product"), profile, df)["status"] == "unavailable"
    assert build_series(widget(None, "product"), profile, df)["status"] == "unavailable"


def test_kinds_of_widget_that_are_not_series_are_unsupported(run) -> None:
    profile, df = run
    scatter = WidgetConfig(widget_id="w", title="t", widget_type="SCATTER_PLOT", metric_column="amount", dimension_column="product")
    assert build_series(scatter, profile, df)["status"] == "unsupported"


def test_only_the_top_groups_are_drawn_and_the_rest_are_counted(run) -> None:
    profile, df = run
    series = build_series(widget("amount", "customer_id"), profile, df, max_groups=5)
    assert series["groups_shown"] == 5 and series["groups_total"] > 5


def test_the_endpoint_serves_a_series_for_a_widget_in_the_dashboard(client: TestClient, csv_upload) -> None:
    uploaded = client.post("/api/v1/datasets", files=csv_upload(shop_frame(), "series_shop.csv")).json()
    dataset_id = uploaded["dataset"]["dataset_id"]
    widgets = [w for tab in uploaded["result"]["dashboard_report"]["tabs"] for w in tab["widgets"] if w["widget_type"] != "KPI_CARD"]
    assert widgets, "the dashboard recommends at least one chart for this data"

    body = client.get(f"/api/v1/datasets/{dataset_id}/widgets/{widgets[0]['widget_id']}/series").json()
    assert body["status"] == "success" and body["series"]["widget_id"] == widgets[0]["widget_id"]
    assert body["series"]["status"] in {"ok", "refused", "unavailable", "unsupported"}

    assert client.get(f"/api/v1/datasets/{dataset_id}/widgets/nope/series").status_code == 404
    assert client.get("/api/v1/datasets/missing/widgets/w/series").status_code == 404
