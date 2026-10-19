"""A column is revenue because of what it is called, not because it holds positive numbers.

Found by the benchmark: the detector said "revenue" for 330 columns of the 25 datasets and 9 of them were right (2.7%). A numeric
column with positive values scored 0.5 with no name evidence at all, and "price" counted as a revenue word, so `unit_price` was
revenue at 1.0. Every one of those wrong readings became a confirm question or a wrong KPI.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from app.common.enums import PhysicalType, SemanticType
from app.intelligence.entity.detectors.revenue_detector import RevenueDetector
from app.intelligence.entity_detector import EntityDetector
from app.intelligence.schema.schema_analyzer import SchemaAnalyzer
from app.models.column_profile import ColumnProfile

DETECTOR = RevenueDetector()


def column(name: str, kind: PhysicalType = PhysicalType.FLOAT, samples=(10.0, 20.5, 30.0)) -> ColumnProfile:
    return ColumnProfile(name=name, physical_type=kind, nullable=False, unique=False, identifier=False, missing_count=0, unique_count=3, sample_values=list(samples))


@pytest.mark.parametrize("name", ["age", "temperature", "chol", "trestbps", "radius1", "X6", "Hour", "cnt", "value", "weight", "score", "balance"])
def test_a_positive_number_with_no_revenue_word_in_its_name_is_not_revenue(name) -> None:
    assert DETECTOR.detect(column(name)) is None


@pytest.mark.parametrize("name", ["unit_price", "UnitPrice", "price", "list_price", "discount_pct", "sales_rate", "sales_count", "revenue_per_customer",
                                   "avg_sales", "sales_margin", "order_id", "quantity_sold", "budget_amount", "cost_amount", "discount_amount", "profit_amount"])
def test_names_that_say_price_rate_count_or_another_measure_are_not_revenue(name) -> None:
    assert DETECTOR.detect(column(name)) is None, name


@pytest.mark.parametrize(
    "name",
    ["sales", "Sales", "revenue", "Total Revenue", "sales_amount", "total_amount", "turnover", "income", "net_income", "amount", "Amt", "billing",
     "gross_sales", "total_price", "sale_price", "selling_price", "line_total_price", "earnings", "gmv", "Sales Amount (INR)"],
)
def test_real_revenue_names_are_still_detected_at_full_confidence(name) -> None:
    result = DETECTOR.detect(column(name))
    assert result is not None and result.semantic_type is SemanticType.REVENUE and result.confidence == 1.0, name


def test_a_revenue_word_on_a_non_numeric_column_is_still_nothing() -> None:
    assert DETECTOR.detect(column("sales_category", PhysicalType.TEXT, ["Retail", "Wholesale"])) is None


def test_the_reason_says_what_it_went_on() -> None:
    result = DETECTOR.detect(column("Sales"))
    assert any("revenue keywords" in e for e in result.evidence)


def test_a_table_of_measurements_yields_no_revenue_entity_and_so_no_confirm_question_about_revenue() -> None:
    """The heart-disease shape: eleven positive numbers, none of them money."""
    rng = np.random.default_rng(3)
    n = 120
    df = pd.DataFrame({"age": rng.integers(30, 80, n), "chol": rng.integers(150, 400, n), "trestbps": rng.integers(90, 190, n), "thalach": rng.integers(80, 200, n),
                       "oldpeak": rng.uniform(0, 5, n).round(1), "patient": [f"P{i}" for i in range(n)]})
    profile = SchemaAnalyzer().analyze(df, dataset_name="clinic.csv")
    entities = EntityDetector().detect(profile, df)
    assert not [e for e in entities if e.entity_type == SemanticType.REVENUE]
    from app.intelligence.ambiguity import build_questions

    assert [q for q in build_questions(profile).questions if q.kind == "column"] == []


def test_a_shop_table_still_reads_amount_as_revenue_and_nothing_else_as_revenue() -> None:
    from tests.kpi.nonsense_data import nonsense_frame

    df = nonsense_frame()
    profile = SchemaAnalyzer().analyze(df, dataset_name="shop.csv")
    kinds = {e.column_name: str(e.entity_type) for e in EntityDetector().detect(profile, df)}
    assert kinds["amount"] == "revenue"
    assert [c for c, k in kinds.items() if k == "revenue"] == ["amount"]


# --- the same rule for quantity and profit: found when the revenue guess stopped hiding them --------------------------------


@pytest.mark.parametrize("name", ["age", "chol", "radius1", "Hour", "temperature", "balance"])
def test_quantity_and_profit_also_need_a_word_in_the_name(name) -> None:
    from app.intelligence.entity.detectors.profit_detector import ProfitDetector
    from app.intelligence.entity.detectors.quantity_detector import QuantityDetector

    assert QuantityDetector().detect(column(name)) is None
    assert ProfitDetector().detect(column(name, samples=(-5.0, 10.0, 3.0))) is None


@pytest.mark.parametrize("name", ["quantity", "Quantity", "qty", "units_sold", "ItemCount"])
def test_real_quantity_names_are_still_quantities(name) -> None:
    from app.intelligence.entity.detectors.quantity_detector import QuantityDetector

    result = QuantityDetector().detect(column(name, PhysicalType.INTEGER, (1, 2, 3)))
    assert result is not None and result.semantic_type is SemanticType.QUANTITY and result.confidence == 1.0


@pytest.mark.parametrize("name", ["profit", "Net Profit", "NetProfit", "gross_margin"])
def test_real_profit_names_are_still_profits(name) -> None:
    from app.intelligence.entity.detectors.profit_detector import ProfitDetector

    result = ProfitDetector().detect(column(name, samples=(-5.0, 10.0, 3.0)))
    assert result is not None and result.semantic_type is SemanticType.PROFIT
