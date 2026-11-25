"""KPIs, decision evidence and the figures behind charts are computed on the person's own values, not on filled-in ones."""
import pandas as pd
import pytest

from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline
from tests.kpi.dax_oracle import evaluate_dax


def records(frame: pd.DataFrame) -> list[dict]:
    return frame.astype(object).where(frame.notna(), None).to_dict("records")


def test_a_total_does_not_include_values_that_cleaning_filled_in(retail_df: pd.DataFrame) -> None:
    # the sample has 2 blank profit cells and one exact duplicate row; cleaning fills the first and drops the second
    execution = PowerPilotIntelligencePipeline().execute(retail_df, dataset_name="retail.csv")

    kpis = {k.name: k for k in execution.result.kpi_report.all_kpis}
    assert "Total Profit" in kpis
    assert kpis["Total Profit"].computed_value == pytest.approx(retail_df["profit"].sum())  # blanks not counted, duplicate row counted
    assert len(execution.analysed_dataframe) == len(retail_df)
    assert execution.analysed_dataframe["profit"].isna().sum() == 2
    assert execution.cleaned_dataframe["profit"].isna().sum() == 0  # statistics still get the filled version


def test_every_shown_kpi_equals_its_dax_on_the_analysed_table(retail_df: pd.DataFrame) -> None:
    execution = PowerPilotIntelligencePipeline().execute(retail_df, dataset_name="retail.csv")
    rows = records(execution.analysed_dataframe)

    kpis = execution.result.kpi_report.all_kpis
    assert kpis
    for kpi in kpis:
        assert evaluate_dax(kpi.formula, rows) == pytest.approx(kpi.computed_value), kpi.name


def test_the_kpi_says_which_table_its_number_comes_from(retail_df: pd.DataFrame) -> None:
    execution = PowerPilotIntelligencePipeline().execute(retail_df, dataset_name="retail.csv")

    notes = " ".join(n for k in execution.result.kpi_report.all_kpis for n in k.verification_note.split(";"))
    assert "analysed dataset" in notes and "cleaned dataset" not in notes
