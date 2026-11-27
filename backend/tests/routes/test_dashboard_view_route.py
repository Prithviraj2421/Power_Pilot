import json

import pandas as pd
from fastapi.testclient import TestClient

BASE = "/api/v1/datasets"


def dashboard(client: TestClient, dataset_id: str, **body):
    return client.post(f"{BASE}/{dataset_id}/dashboard", json=body)


def test_an_empty_request_is_the_unfiltered_dashboard(client: TestClient, registered_dataset_id: str, retail_df: pd.DataFrame) -> None:
    response = client.post(f"{BASE}/{registered_dataset_id}/dashboard")

    assert response.status_code == 200
    view = response.json()["dashboard"]
    assert view["summary"]["rows_total"] == view["summary"]["rows_used"] == len(retail_df)
    assert view["kpis"] and view["catalog"]["measures"]
    assert view["applied"]["active"] is False


def test_a_filter_narrows_every_number_to_the_rows_that_pass(client: TestClient, registered_dataset_id: str, retail_df: pd.DataFrame) -> None:
    catalog = dashboard(client, registered_dataset_id).json()["dashboard"]["catalog"]
    slicer = catalog["slicers"][0]
    value = slicer["values"][0]

    view = dashboard(client, registered_dataset_id, filters={"categories": {slicer["column"]: [value["value"]]}}).json()["dashboard"]

    assert view["summary"]["rows_used"] == value["rows"] < len(retail_df)
    assert view["applied"]["active"] is True
    json.dumps(view, allow_nan=False)


def test_a_request_it_cannot_honour_is_a_422_with_a_plain_reason(client: TestClient, registered_dataset_id: str) -> None:
    response = dashboard(client, registered_dataset_id, filters={"categories": {"nonsense": ["x"]}})

    assert response.status_code == 422
    assert "nonsense" in response.json()["detail"]


def test_an_unknown_dataset_is_a_404(client: TestClient) -> None:
    assert dashboard(client, "does-not-exist").status_code == 404
