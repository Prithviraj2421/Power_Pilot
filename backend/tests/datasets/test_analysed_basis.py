"""An upload is analysed on the analysed table; a registry row stamped "cleaned" by an older version is treated the same way."""
import sqlite3

import pandas as pd
import pytest

from app.datasets.service import DatasetService


def test_a_new_upload_is_stamped_analysed_and_keeps_both_tables(dataset_service: DatasetService, retail_csv_bytes: bytes, retail_df: pd.DataFrame) -> None:
    analysis = dataset_service.register(retail_csv_bytes, "retail.csv")

    assert analysis.record.verify_on == "analysed"
    assert len(analysis.analysed_dataframe) == len(retail_df)  # nothing dropped
    assert len(analysis.cleaned_dataframe) == len(retail_df) - 1  # the duplicate row is gone from the cleaned one
    assert dataset_service.kpi_frame(analysis) is analysis.analysed_dataframe


def test_an_older_record_stamped_cleaned_is_recomputed_on_the_analysed_table(dataset_service: DatasetService, retail_csv_bytes: bytes, retail_df: pd.DataFrame) -> None:
    analysis = dataset_service.register(retail_csv_bytes, "retail.csv")
    store = dataset_service._store
    with sqlite3.connect(store._db_path) as connection:  # what a registry written before the analysed table existed holds
        connection.execute("UPDATE datasets SET verify_on = 'cleaned'")
    dataset_service._cache.invalidate(analysis.dataset_id)

    again = dataset_service.get_analysis(analysis.dataset_id)

    kpis = {k.name: k for k in again.result.kpi_report.all_kpis}
    assert kpis["Total Profit"].computed_value == pytest.approx(retail_df["profit"].sum())
    assert again.record.verify_on == "cleaned"  # the row is untouched; only the meaning is mapped
