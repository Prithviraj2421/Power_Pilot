"""A label stored as a number is not a measure, and a code that repeats is not a broken key.

Found by running the app on a shop table: "pincode" got a CRITICAL "identifier column has 956 duplicate key collisions (99.6%)", an IQR
outlier warning and an "Extreme Outlier Cluster in 'pincode'" insight. The duplicate check also matched "id" and "code" as letters
inside other words ("paid_amount", "width", "decode").
"""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from app.data_quality.plugins.validators.duplicate_validator import DuplicateValidator
from app.data_quality.plugins.validators.outlier_validator import OutlierValidator
from app.intelligence.kpi.additivity import name_says_identifier
from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline

from tests.kpi.nonsense_data import nonsense_frame


@pytest.mark.parametrize("name", ["id", "order_id", "OrderID", "CustomerID", "invoice_no", "Invoice No", "pincode", "PinCode", "postal_code", "phone", "phone_number", "sku", "Row ID"])
def test_names_that_say_label(name) -> None:
    assert name_says_identifier(name), name


@pytest.mark.parametrize("name", ["paid_amount", "width", "valid_from", "decode_rate", "hidden", "provider", "identity_score", "amount", "quantity", "Sales", "discount_pct", "number_of_units", "temperature"])
def test_names_that_merely_contain_the_letters_do_not(name) -> None:
    assert not name_says_identifier(name), name


def test_a_repeating_code_is_not_a_key_collision() -> None:
    df = pd.DataFrame({"pincode": [400001, 411001, 560001, 400001] * 25, "category_code": ["A", "B", "C", "A"] * 25, "sales": np.arange(100)})
    assert [i for i in DuplicateValidator().validate(df) if i.issue_type == "DUPLICATE_IDENTIFIER"] == []


def test_a_real_key_with_a_few_repeats_is_still_critical() -> None:
    ids = [f"INV-{i:04d}" for i in range(100)]
    ids[50] = ids[10]
    ids[60] = ids[11]
    issues = DuplicateValidator().validate(pd.DataFrame({"invoice_no": ids, "amount": np.arange(100)}))
    found = [i for i in issues if i.issue_type == "DUPLICATE_IDENTIFIER"]
    assert len(found) == 1 and found[0].column == "invoice_no" and found[0].affected_count == 2
    assert found[0].severity.value == "CRITICAL" or str(found[0].severity).endswith("CRITICAL")


@pytest.mark.parametrize("column", ["paid_amount", "width", "decode_rate"])
def test_a_column_that_only_contains_the_letters_id_or_code_is_not_checked_as_a_key(column) -> None:
    df = pd.DataFrame({column: [1, 1, 2, 2, 3, 3] * 10})
    assert [i for i in DuplicateValidator().validate(df) if i.issue_type == "DUPLICATE_IDENTIFIER"] == []


def test_outliers_are_not_reported_for_a_label_but_still_are_for_a_measure() -> None:
    rng = np.random.default_rng(2)
    values = np.append(rng.normal(100, 5, 200), [900, 950])
    df = pd.DataFrame({"pincode": np.append(np.full(200, 400001), [999999, 111111]), "amount": values})
    columns = {i.column for i in OutlierValidator().validate(df)}
    assert "amount" in columns and "pincode" not in columns


def test_no_layer_of_the_pipeline_reports_on_the_labels_of_a_shop_table() -> None:
    df = nonsense_frame()
    result = PowerPilotIntelligencePipeline().execute(df, "shop.csv", domain_override="retail").result
    labels = ("pincode", "phone", "invoice_no")

    quality = [i for i in result.quality_report.issues if i.column in labels] if hasattr(result.quality_report, "issues") else []
    assert quality == []
    outliers = [o for o in result.data_intelligence_report.outliers if o.column_name in labels]
    assert outliers == []
    texts = " ".join(f"{i.title} {i.description}" for i in result.insight_report.insights if i.category != "KPI")  # a KPI may legitimately count distinct invoices
    assert not any(label in texts for label in labels), texts
    # the genuine findings are still there
    assert any("amount" in i.title or "stock" in i.title.lower() for i in result.insight_report.insights)
