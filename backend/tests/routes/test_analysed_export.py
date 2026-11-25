"""The table to load into Power BI is the one the app's numbers came from, so DAX on it equals what the app shows."""
import io

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from tests.kpi.dax_oracle import evaluate_dax

BASE = "/api/v1/export-center"


def test_the_analysed_csv_keeps_blanks_and_duplicates(client: TestClient, registered_dataset_id: str, retail_df: pd.DataFrame) -> None:
    response = client.post(f"{BASE}/{registered_dataset_id}/analysed-data")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "Analysed_" in response.headers["content-disposition"]
    exported = pd.read_csv(io.BytesIO(response.content))
    assert len(exported) == len(retail_df)  # the duplicate row is kept
    assert exported["profit"].isna().sum() == 2  # blanks are not filled


def test_dax_on_the_exported_csv_equals_every_kpi_the_app_shows(client: TestClient, registered_dataset_id: str) -> None:
    result = client.get(f"/api/v1/datasets/{registered_dataset_id}/result").json()
    result = result.get("result", result)
    kpis = result["kpi_report"]["primary_kpis"] + result["kpi_report"]["secondary_kpis"]
    exported = pd.read_csv(io.BytesIO(client.post(f"{BASE}/{registered_dataset_id}/analysed-data").content))
    rows = exported.astype(object).where(exported.notna(), None).to_dict("records")

    assert kpis
    for kpi in kpis:
        assert evaluate_dax(kpi["formula"], rows) == pytest.approx(kpi["computed_value"]), kpi["name"]


def test_m_script_and_dax_name_the_analysed_dataset(retail_df: pd.DataFrame) -> None:
    from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline
    from app.services.powerbi_export_service import PowerBIExportService

    result = PowerPilotIntelligencePipeline().execute(retail_df, dataset_name="retail.csv").result

    m_script = PowerBIExportService.generate_power_query_m(result.dataset_profile)
    dax = PowerBIExportService.generate_dax_script(result.kpi_report, "retail")

    assert "Analysed_" in m_script and "Analysed Dataset" in m_script and "Cleaned" not in m_script
    assert "computed on the analysed dataset" in dax
