"""What the UI needs to write a number: how a KPI's value is written (money / percent / count / number) and the dataset's currency."""

import pandas as pd

from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline


def _frame(amount_column: str) -> pd.DataFrame:
    rows = 40
    return pd.DataFrame(
        {
            "invoice_no": [1000 + i for i in range(rows)],
            "order_date": pd.date_range("2024-01-01", periods=rows, freq="D").strftime("%Y-%m-%d"),
            "customer_id": [i % 9 for i in range(rows)],
            "product": [["Tea", "Rice", "Oil", "Soap"][i % 4] for i in range(rows)],
            amount_column: [100.0 + (i * 7) % 90 for i in range(rows)],
            "quantity": [1 + i % 5 for i in range(rows)],
        }
    )


def _run(amount_column: str):
    return PowerPilotIntelligencePipeline().run_pipeline(_frame(amount_column), dataset_name="shop.csv")


def test_currency_is_stored_with_its_evidence_when_the_data_says_inr() -> None:
    result = _run("amount_inr")
    metadata = result.dataset_profile.metadata
    assert metadata["currency"] == "INR"
    assert any("amount_inr" in line for line in metadata["currency_evidence"])


def test_no_evidence_means_no_currency_not_a_guess() -> None:
    result = _run("amount")
    assert result.dataset_profile.metadata["currency"] is None
    assert result.dataset_profile.metadata["currency_evidence"] == []


def test_every_verified_kpi_says_how_its_value_is_written() -> None:
    result = _run("amount")
    kpis = result.kpi_report.all_kpis
    assert kpis, "the fixture must produce verified KPIs"
    assert all(k.value_kind in {"money", "percent", "count", "number"} for k in kpis if k.expression is not None)
    by_name = {k.name: k.value_kind for k in kpis}
    revenue = next(kind for name, kind in by_name.items() if "revenue" in name.lower() or "sales" in name.lower())
    assert revenue == "money"
    assert any(kind == "count" for kind in by_name.values())
