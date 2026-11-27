"""On a server that keeps each person's data separate, no route lets one owner reach another's datasets, reports or export history."""
import io
from types import SimpleNamespace

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.datasets.scoped import owner_scoped_service
from app.intelligence.explain.service import get_kpi_service
from app.main import app
from app.reverse.service import get_report_store

A = {"X-PowerPilot-Owner": "a" * 24}
B = {"X-PowerPilot-Owner": "b" * 24}


@pytest.fixture
def cloud(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("POWERPILOT_REQUIRE_OWNER", "true")
    get_settings.cache_clear()
    yield TestClient(app)
    monkeypatch.undo()
    get_settings.cache_clear()


@pytest.fixture
def uploaded(cloud: TestClient, retail_csv_bytes: bytes) -> str:
    # a different byte string per test run is not needed: owners dedupe separately, and A's copy is what these tests use
    response = cloud.post("/api/v1/datasets", files={"file": ("retail.csv", io.BytesIO(retail_csv_bytes), "text/csv")}, headers=A)
    assert response.status_code == 201, response.text
    return response.json()["dataset"]["dataset_id"]


def test_a_request_without_an_owner_is_refused_on_such_a_server(cloud: TestClient) -> None:
    assert cloud.get("/api/v1/datasets").status_code == 400
    assert cloud.get("/api/v1/datasets", headers={"X-PowerPilot-Owner": "short"}).status_code == 400
    assert cloud.get("/api/v1/datasets", headers=A).status_code == 200


def test_another_owner_sees_nothing_and_every_way_in_is_a_404(cloud: TestClient, uploaded: str) -> None:
    assert [d["dataset_id"] for d in cloud.get("/api/v1/datasets", headers=A).json()["datasets"]] == [uploaded]
    assert cloud.get("/api/v1/datasets", headers=B).json()["datasets"] == []

    assert cloud.get(f"/api/v1/datasets/{uploaded}", headers=B).status_code == 404
    assert cloud.get(f"/api/v1/datasets/{uploaded}/result", headers=B).status_code == 404
    assert cloud.get(f"/api/v1/datasets/{uploaded}/widgets/w_trend_rev/series", headers=B).status_code == 404
    assert cloud.post(f"/api/v1/datasets/{uploaded}/dashboard", json={}, headers=B).status_code == 404
    assert cloud.get(f"/api/v1/datasets/{uploaded}/kpis/total-sales-revenue/explain", headers=B).status_code == 404
    assert cloud.post(f"/api/v1/export-center/{uploaded}/analysed-data", headers=B).status_code == 404
    assert cloud.post(f"/api/v1/export-center/{uploaded}/cleaned-data", headers=B).status_code == 404
    assert cloud.delete(f"/api/v1/datasets/{uploaded}", headers=B).status_code == 404

    # the owner is unaffected by B's attempts
    assert cloud.get(f"/api/v1/datasets/{uploaded}", headers=A).status_code == 200
    assert cloud.post(f"/api/v1/export-center/{uploaded}/analysed-data", headers=A).status_code == 200
    assert cloud.post(f"/api/v1/datasets/{uploaded}/dashboard", json={}, headers=A).status_code == 200


def test_export_history_is_each_owners_own(cloud: TestClient, uploaded: str) -> None:
    cloud.post(f"/api/v1/export-center/{uploaded}/analysed-data", headers=A)

    mine = cloud.get("/api/v1/export-center/history", headers=A).json()
    theirs = cloud.get("/api/v1/export-center/history", headers=B).json()

    assert mine["total"] >= 1 and {h["dataset_name"] for h in mine["history"]} == {"retail.csv"}
    assert theirs["total"] == 0 and theirs["history"] == []
    assert cloud.get("/api/v1/export-center/history", params={"dataset_id": uploaded}, headers=B).status_code == 404


def test_a_reverse_report_follows_its_dataset(cloud: TestClient, uploaded: str) -> None:
    report = SimpleNamespace(dataset_id=uploaded, live=False, filename="r.xlsx", to_dict=lambda: {"report_id": "owned-report"})
    get_report_store().put("owned-report", report)

    assert cloud.get("/api/v1/reverse/owned-report", headers=A).status_code == 200
    assert cloud.get("/api/v1/reverse/owned-report", headers=B).status_code == 404


def test_the_health_check_does_not_reveal_how_many_datasets_exist(cloud: TestClient, uploaded: str) -> None:
    body = cloud.get("/health").json()

    assert body["status"] == "healthy"
    assert "registered_datasets" not in body


def test_every_route_that_takes_a_dataset_goes_through_the_owner_check() -> None:
    """A new route that forgets the owner-scoped dependency would let anyone open anyone's data; this fails when one does."""

    def dependencies(dependant) -> set:
        found = {dependant.call}
        for sub in dependant.dependencies:
            found |= dependencies(sub)
        return found

    unscoped = []
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        touches_data = "{dataset_id}" in route.path or "{report_id}" in route.path or route.path == "/api/v1/export-center/history"
        if not touches_data or route.path.startswith("/api/v1/powerbi-live"):  # that one is guarded by a per-launch token, on the person's own machine
            continue
        calls = dependencies(route.dependant)
        if owner_scoped_service not in calls and get_kpi_service not in calls:
            unscoped.append(f"{sorted(route.methods)} {route.path}")

    assert unscoped == []
