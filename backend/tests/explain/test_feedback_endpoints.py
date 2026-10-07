"""The trust loop over HTTP: explain, page the rows, answer the spot-check, fix the column. Fixes survive a restart."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.datasets.service import DatasetService, get_dataset_service
from app.datasets.store import DatasetStore
from app.intelligence.explain.service import KpiService, get_kpi_service
from app.main import app
from app.powerbi_live.service import ApplyItem, LiveModelService, make_kpi_id

from tests.kpi.nonsense_data import nonsense_frame
from tests.powerbi_live.fake_connector import FakeConnector

REVENUE = "total-sales-revenue"


def build(tmp_path: Path) -> DatasetService:
    return DatasetService(DatasetStore(tmp_path / "registry.sqlite3", tmp_path / "datasets"))


@pytest.fixture
def service(tmp_path) -> DatasetService:
    return build(tmp_path)


@pytest.fixture
def client(service):
    app.dependency_overrides[get_dataset_service] = lambda: service
    app.dependency_overrides[get_kpi_service] = lambda: KpiService(service)
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def dataset_id(client) -> str:
    csv = nonsense_frame().to_csv(index=False).encode()
    response = client.post("/api/v1/datasets", files={"file": ("shop.csv", csv, "text/csv")})
    assert response.status_code == 201
    return response.json()["dataset"]["dataset_id"]


def url(dataset_id: str, kpi: str, action: str) -> str:
    return f"/api/v1/datasets/{dataset_id}/kpis/{kpi}/{action}"


def formula_of(service: DatasetService, dataset_id: str, key: str = REVENUE) -> str:
    return next(k.formula for k in service.get_analysis(dataset_id).result.kpi_report.all_kpis if k.trace.key == key)


# --- explain -----------------------------------------------------------------------------------------------------------


def test_explain_returns_the_card_for_a_kpi_by_slug_or_full_id(client, dataset_id) -> None:
    by_slug = client.get(url(dataset_id, REVENUE, "explain"))
    by_id = client.get(url(dataset_id, f"{dataset_id}:{REVENUE}", "explain"))
    assert by_slug.status_code == by_id.status_code == 200
    card = by_slug.json()["card"]
    assert card["name"] == "Total Sales Revenue" and card["lang"] == "en" and card["rephrased"] is False
    assert by_id.json()["card"]["value"] == card["value"]


@pytest.mark.parametrize("lang", ["hi", "mr"])
def test_explain_speaks_hindi_and_marathi(client, dataset_id, lang) -> None:
    card = client.get(url(dataset_id, REVENUE, "explain"), params={"lang": lang}).json()["card"]
    assert card["lang"] == lang and card["titles"]["how"] != "How we got it"


def test_a_language_that_is_not_offered_is_a_validation_error(client, dataset_id) -> None:
    assert client.get(url(dataset_id, REVENUE, "explain"), params={"lang": "fr"}).status_code == 422


def test_an_unknown_kpi_or_dataset_is_a_404(client, dataset_id) -> None:
    assert client.get(url(dataset_id, "no-such-kpi", "explain")).status_code == 404
    assert client.get(url("nodataset", REVENUE, "explain")).status_code == 404


def test_the_rows_behind_a_kpi_can_be_paged(client, dataset_id) -> None:
    page = client.get(url(dataset_id, REVENUE, "rows"), params={"offset": 10, "limit": 5}).json()
    assert page["total"] == 960 and page["offset"] == 10 and len(page["rows"]) == 5 and page["columns"] == ["amount"]
    assert client.get(url(dataset_id, REVENUE, "rows"), params={"limit": 0}).status_code == 422


# --- spot-check --------------------------------------------------------------------------------------------------------


def test_yes_and_dont_know_are_stored_without_changing_anything(client, service, dataset_id) -> None:
    before = formula_of(service, dataset_id)
    for answer in ("yes", "dont_know"):
        out = client.post(url(dataset_id, REVENUE, "spot-check"), json={"answer": answer}).json()
        assert out["answer"] == answer and "alternatives" not in out
    assert client.get(url(dataset_id, REVENUE, "explain")).json()["card"]["feedback"]["spot_check"] == "dont_know"
    assert formula_of(service, dataset_id) == before


def test_no_returns_the_alternatives_from_the_trace_marking_the_ones_that_would_be_refused(client, dataset_id) -> None:
    out = client.post(url(dataset_id, REVENUE, "spot-check"), json={"answer": "no"}).json()
    role = next(r for r in out["alternatives"] if r["role"] == "revenue")
    options = {o["column"]: o for o in role["options"]}
    assert role["chosen"] == "amount"
    assert options["unit_price"]["refused"] is True and "per-item" in options["unit_price"]["reason"]
    assert options["qty"]["refused"] is False


def test_the_answer_survives_a_new_service_on_the_same_registry(client, service, dataset_id, tmp_path) -> None:
    client.post(url(dataset_id, REVENUE, "spot-check"), json={"answer": "no"})
    again = build(tmp_path)  # a restart: same sqlite file, empty cache
    assert again.get_record(dataset_id).feedback["spot_checks"][REVENUE]["answer"] == "no"


def test_bad_answers_and_extra_fields_are_rejected(client, dataset_id) -> None:
    assert client.post(url(dataset_id, REVENUE, "spot-check"), json={"answer": "maybe"}).status_code == 422
    assert client.post(url(dataset_id, REVENUE, "spot-check"), json={"answer": "yes", "x": 1}).status_code == 422
    assert client.post(url(dataset_id, "nope", "spot-check"), json={"answer": "yes"}).status_code == 404


# --- fix ---------------------------------------------------------------------------------------------------------------


def fix(client, dataset_id, **body):
    return client.post(url(dataset_id, REVENUE, "fix"), json={"role": "revenue", **body})


def test_a_sensible_choice_is_applied_rebuilt_through_both_gates_and_returned(client, service, dataset_id) -> None:
    out = fix(client, dataset_id, column="qty").json()
    assert out["applied"] is True and out["kpi"]["formula"] == "SUM('shop'[qty])"
    assert out["kpi"]["sensible"] and out["kpi"]["verified"]
    assert out["kpi"]["trace"]["notes"][0]["code"] == "fix.set_by_you"
    assert out["result"]["kpi_report"]["all_kpis"][0]["trace"]["roles"]  # the whole new analysis comes back
    assert formula_of(service, dataset_id) == "SUM('shop'[qty])"


def test_the_fix_survives_a_cache_drop_and_a_restart(client, service, dataset_id, tmp_path) -> None:
    fix(client, dataset_id, column="qty")
    service._cache.invalidate(dataset_id)
    assert formula_of(service, dataset_id) == "SUM('shop'[qty])"
    assert formula_of(build(tmp_path), dataset_id) == "SUM('shop'[qty])"  # a fresh process, recomputed from the registry


def test_a_choice_that_makes_no_sense_is_refused_in_plain_words_and_nothing_is_stored(client, service, dataset_id) -> None:
    out = fix(client, dataset_id, column="unit_price").json()
    assert out["applied"] is False and out["can_force"] is True
    assert "unit_price" in out["reason"] and "adding it up" in out["reason"] and "Traceback" not in out["reason"]
    assert formula_of(service, dataset_id) == "SUM('shop'[amount])"
    assert service.get_record(dataset_id).kpi_fixes == {}


def test_force_applies_it_anyway_and_the_card_says_so(client, service, dataset_id) -> None:
    out = fix(client, dataset_id, column="unit_price", force=True).json()
    assert out["applied"] is True and out["kpi"]["formula"] == "SUM('shop'[unit_price])"
    assert out["kpi"]["warnings"] and [n["code"] for n in out["kpi"]["trace"]["notes"]] == ["fix.set_by_you", "fix.forced"]
    card = client.get(url(dataset_id, REVENUE, "explain")).json()["card"]
    assert any("you used it even though" in n for n in card["notes"]) and card["warnings"]
    assert formula_of(service, dataset_id) == "SUM('shop'[unit_price])"  # and it stays


def test_a_column_that_cannot_be_calculated_is_never_applied_not_even_with_force(client, service, dataset_id) -> None:
    out = fix(client, dataset_id, column="product", force=True).json()
    assert out["applied"] is False and out["can_force"] is False and "cannot be used" in out["reason"]
    assert service.get_record(dataset_id).kpi_fixes == {}


def test_the_same_column_is_a_no_op(client, dataset_id) -> None:
    out = fix(client, dataset_id, column="amount").json()
    assert out["applied"] is False and "already" in out["reason"]


def test_unknown_roles_and_columns_are_client_errors(client, dataset_id) -> None:
    assert fix(client, dataset_id, column="nope").status_code == 400
    assert client.post(url(dataset_id, REVENUE, "fix"), json={"role": "sparkles", "column": "qty"}).status_code == 400
    assert client.post(url(dataset_id, REVENUE, "fix"), json={"role": "revenue", "column": "qty", "extra": 1}).status_code == 422
    assert client.post(url(dataset_id, "nope", "fix"), json={"role": "revenue", "column": "qty"}).status_code == 404


def test_a_fix_changes_only_that_kpi(client, service, dataset_id) -> None:
    others = {k.name: k.formula for k in service.get_analysis(dataset_id).result.kpi_report.all_kpis if k.name != "Total Sales Revenue"}
    fix(client, dataset_id, column="qty")
    after = {k.name: k.formula for k in service.get_analysis(dataset_id).result.kpi_report.all_kpis if k.name != "Total Sales Revenue"}
    assert {n: f for n, f in after.items() if n in others and "amount" not in others[n]} == {n: f for n, f in others.items() if "amount" not in f}


def test_confirming_what_a_column_is_keeps_the_fixes(client, service, dataset_id) -> None:
    fix(client, dataset_id, column="qty")
    service.confirm(dataset_id, {"store": "unknown"})
    assert formula_of(service, dataset_id) == "SUM('shop'[qty])"


# --- registry ----------------------------------------------------------------------------------------------------------


def test_a_registry_created_before_feedback_existed_is_migrated(tmp_path) -> None:
    db = tmp_path / "old.sqlite3"
    build(tmp_path / "x")  # a current store, to copy the schema from
    con = sqlite3.connect(db)
    con.executescript(
        """CREATE TABLE datasets (dataset_id TEXT PRIMARY KEY, filename TEXT NOT NULL, stored_path TEXT NOT NULL, size_bytes INTEGER NOT NULL,
        content_sha256 TEXT NOT NULL, original_rows INTEGER NOT NULL, total_rows INTEGER NOT NULL, total_columns INTEGER NOT NULL,
        detected_domain TEXT NOT NULL, domain_confidence REAL NOT NULL, quality_grade TEXT NOT NULL, quality_score REAL NOT NULL,
        quality_issues_count INTEGER NOT NULL, created_at TEXT NOT NULL, last_accessed_at TEXT NOT NULL);
        INSERT INTO datasets VALUES ('old1','a.csv','/x',1,'h',1,1,1,'retail',0.9,'A',90.0,0,'2024-01-01','2024-01-01');"""
    )
    con.commit()
    con.close()
    store = DatasetStore(db, tmp_path / "datasets")
    record = store.get("old1")
    assert record.feedback == {"kpi_fixes": {}, "spot_checks": {}}
    store.set_feedback("old1", {"kpi_fixes": {"k": {"revenue": {"column": "c"}}}, "spot_checks": {}})
    assert store.get("old1").kpi_fixes == {"k": {"revenue": {"column": "c"}}}


def test_a_new_upload_registers_with_no_feedback(service, dataset_id) -> None:
    assert service.get_record(dataset_id).feedback == {"kpi_fixes": {}, "spot_checks": {}}


# --- Power BI live: a fixed KPI goes through the existing apply flow and the engine check ------------------------------


def test_a_fixed_kpi_is_written_to_the_model_only_after_the_engine_agrees(service) -> None:
    table = "Shop Data"
    connector = FakeConnector({table: nonsense_frame()})
    live = LiveModelService(connector, service, max_rows=500_000)
    analysis = next(t for t in live.analyze([table])["tables"] if t["table"] == table)
    dataset_id = analysis["dataset_id"]

    kpis = KpiService(service)
    outcome = kpis.fix(dataset_id, make_kpi_id(dataset_id, "Total Sales Revenue"), "revenue", "qty")
    assert outcome["applied"] is True

    fresh = next(t for t in live.analyze([table])["tables"] if t["table"] == table)
    kpi = next(k for k in fresh["kpis"] if k["name"] == "Total Sales Revenue")
    assert f"[qty]" in kpi["formula"]
    result = live.apply([ApplyItem(table, kpi["id"])])["results"][0]
    assert result["status"] == "written" and result["engine_value"] == pytest.approx(nonsense_frame()["qty"].sum())
    assert connector.measures[0].expression == kpi["formula"]
