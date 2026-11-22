"""A profit column that is in the data is used, not ignored (retail) and not replaced by revenue minus expense (finance).

Found by the benchmark's recovery check: golden_superstore proposed no profit KPI although a profit column was detected, and synthetic_finance reported
"profit" as revenue - expense (4.3M) while its own profit column summed to 1.75M. The column is resolved through the detected entity / its name (rule 1).
"""
from app.common.enums import DatasetDomain, PhysicalType
from app.intelligence.kpi.ir import Measure, Op, Ratio, columns_of
from app.intelligence.kpi.plugins.finance_kpi_plugin import FinanceKPIPlugin
from app.intelligence.kpi.plugins.retail_kpi_plugin import RetailKPIPlugin

I, F, T = PhysicalType.INTEGER, PhysicalType.FLOAT, PhysicalType.TEXT


def test_retail_proposes_total_profit_and_margin_from_the_profit_column(make_profile) -> None:
    profile = make_profile("shop.csv", DatasetDomain.RETAIL, ("Order ID", T, True), ("Sales", F), ("Profit", F))

    results = {k.name: k for k in RetailKPIPlugin().recommend(profile)}

    assert results["Total Profit"].expression == Measure(Op.SUM, "Profit")
    margin = results["Profit Margin"].expression
    assert isinstance(margin, Ratio) and margin.scale == 100
    assert columns_of(margin) == ("Profit", "Sales")


def test_retail_without_a_profit_column_proposes_no_profit_kpi(make_profile) -> None:
    profile = make_profile("shop.csv", DatasetDomain.RETAIL, ("Order ID", T, True), ("Sales", F))

    assert not {"Total Profit", "Profit Margin"} & {k.name for k in RetailKPIPlugin().recommend(profile)}


def test_finance_sums_the_profit_column_when_there_is_one(make_profile) -> None:
    profile = make_profile("ledger.csv", DatasetDomain.FINANCE, ("revenue", F), ("expense", F), ("profit", F))

    results = {k.name: k for k in FinanceKPIPlugin().recommend(profile)}

    assert results["Net Profit"].expression == Measure(Op.SUM, "profit")
    assert "Net EBITDA Profit" not in results  # one profit number, not two that disagree
    assert results["Profit Margin"].expression.scale == 100


def test_finance_without_a_profit_column_still_subtracts(make_profile) -> None:
    profile = make_profile("ledger.csv", DatasetDomain.FINANCE, ("revenue", F), ("expense", F))

    assert "Net EBITDA Profit" in {k.name for k in FinanceKPIPlugin().recommend(profile)}
