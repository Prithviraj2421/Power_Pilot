"""The interactive dashboard: every number is computed, independently here with plain pandas, on exactly the rows that pass the filters."""
import json

import numpy as np
import pandas as pd
import pytest

from app.intelligence.dashboard.studio import StudioError, build_view
from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline

DAYS = 233  # 2024-01-01 .. 2024-08-20: August is a partial month (20 of 31 days)


def shop_frame() -> pd.DataFrame:
    rng = np.random.default_rng(3)
    day = np.arange(DAYS)
    return pd.DataFrame(
        {
            "order_id": 7000 + day,
            "order_date": (pd.Timestamp("2024-01-01") + pd.to_timedelta(day, unit="D")).strftime("%Y-%m-%d"),
            "region": np.array(["North", "South", "East", "West"])[day % 4],
            "segment": np.array(["Retail", "Corporate", "Online"])[(day // 4) % 3],
            "sales": (100 + (day % 9) * 40 + (day % 4) * 25).astype(float),
            "quantity": (day % 5) + 1,
            "discount": np.round(rng.uniform(0, 0.4, DAYS), 2),
            "customer_id": "C" + (day % 30).astype(str),
        }
    )


@pytest.fixture(scope="module")
def shop():
    df = shop_frame()
    execution = PowerPilotIntelligencePipeline().execute(df, dataset_name="shop.csv")
    return df, execution


def view(shop, **payload):
    df, execution = shop
    return build_view(execution.result.dataset_profile, execution.analysed_dataframe, execution.result.kpi_report, execution.result.relationship_report, payload)


def chart(result, chart_id):
    return next(c for c in result["charts"] if c["id"] == chart_id)


def test_the_catalog_says_what_can_be_filtered_and_picked(shop) -> None:
    df, _ = shop
    result = view(shop)

    catalog = result["catalog"]
    assert catalog["date"] == {"column": "order_date", "min": "2024-01-01", "max": "2024-08-20"}
    slicers = {s["column"]: s for s in catalog["slicers"]}
    assert {"region", "segment"} <= set(slicers)
    assert {v["value"]: v["rows"] for v in slicers["region"]["values"]} == df["region"].value_counts().to_dict()
    measures = {m["column"]: m for m in catalog["measures"]}
    assert measures["sales"]["aggregate"] == "sum" and measures["sales"]["default"] is True
    assert measures["discount"]["aggregate"] == "mean"  # a rate is averaged, never summed
    assert measures["order_id"]["aggregate"] == "distinct"  # an identifier is only ever counted (how many different), never added up
    assert result["summary"]["rows_total"] == result["summary"]["rows_used"] == DAYS


def test_without_filters_a_kpi_tile_is_the_verified_kpis_own_value(shop) -> None:
    df, _ = shop
    tiles = {t["name"]: t for t in view(shop)["kpis"]}

    revenue = next(t for n, t in tiles.items() if "Revenue" in n or "Sales" in n)
    assert revenue["value"] == pytest.approx(df["sales"].sum())
    # eight months, the last (August, 20 of 31 days) unfinished: the line stops at July instead of drawing a false collapse
    assert [p["label"] for p in revenue["spark"]] == [f"2024-0{m}" for m in range(1, 8)]
    july = df[df["order_date"].str[:7] == "2024-07"]["sales"].sum()
    assert revenue["spark"][-1]["value"] == pytest.approx(july)


def test_a_category_filter_recomputes_every_number_on_those_rows_only(shop) -> None:
    df, _ = shop
    north = df[df["region"] == "North"]

    result = view(shop, filters={"categories": {"region": ["North"]}})

    assert result["summary"]["rows_used"] == len(north)
    assert result["applied"]["active"] is True
    revenue = next(t for t in result["kpis"] if "Revenue" in t["name"] or "Sales" in t["name"])
    assert revenue["value"] == pytest.approx(north["sales"].sum())
    by_segment = chart(result, "second_dimension")
    assert {p["label"]: p["value"] for p in by_segment["points"]} == pytest.approx(north.groupby("segment")["sales"].sum().to_dict())


def test_a_date_range_includes_both_end_days(shop) -> None:
    df, _ = shop
    mask = (df["order_date"] >= "2024-03-01") & (df["order_date"] <= "2024-03-31")

    result = view(shop, filters={"date": {"from": "2024-03-01", "to": "2024-03-31"}})

    assert result["summary"]["rows_used"] == int(mask.sum()) == 31
    assert result["summary"]["date_from"] == "2024-03-01" and result["summary"]["date_to"] == "2024-03-31"


def test_a_kpi_is_compared_with_the_window_just_before_a_date_range(shop) -> None:
    df, _ = shop
    march = df[(df["order_date"] >= "2024-03-01") & (df["order_date"] <= "2024-03-31")]
    february = df[(df["order_date"] >= "2024-01-30") & (df["order_date"] <= "2024-02-29")]  # the 31 days before

    result = view(shop, filters={"date": {"from": "2024-03-01", "to": "2024-03-31"}})

    revenue = next(t for t in result["kpis"] if "Revenue" in t["name"] or "Sales" in t["name"])
    assert revenue["compare"]["label"] == "vs the 31 days before"
    assert revenue["compare"]["current"] == pytest.approx(march["sales"].sum())
    assert revenue["compare"]["previous"] == pytest.approx(february["sales"].sum())
    assert revenue["compare"]["change_pct"] == pytest.approx((march["sales"].sum() - february["sales"].sum()) / february["sales"].sum() * 100)


def test_the_trend_is_monthly_sums_and_marks_the_unfinished_month(shop) -> None:
    df, _ = shop
    monthly = df.assign(month=df["order_date"].str[:7]).groupby("month")["sales"].sum()

    trend = chart(view(shop), "trend")

    assert {p["label"]: p["value"] for p in trend["points"]} == pytest.approx(monthly.to_dict())
    assert trend["partial_last"] is True  # 20 of 31 days of August
    assert trend["provenance"]["rows_used"] == DAYS


def test_the_latest_callout_leaves_out_the_unfinished_month(shop) -> None:
    df, _ = shop
    july, june = (df[df["order_date"].str[:7] == m]["sales"].sum() for m in ("2024-07", "2024-06"))

    latest = next(c for c in view(shop)["callouts"] if c["id"] == "latest")

    text = "".join(p.get("text", "") for p in latest["parts"])
    assert "2024-07" in text and "2024-06" in text and "2024-08" not in text
    values = [p["value"] for p in latest["parts"] if "value" in p]
    assert values[0] == pytest.approx(abs((july - june) / june * 100))


def test_the_biggest_group_and_its_share_are_computed(shop) -> None:
    df, _ = shop
    by_region = df.groupby("region")["sales"].sum().sort_values(ascending=False)

    leader = next(c for c in view(shop, dimension="region")["callouts"] if c["id"] == "leader")

    values = [p["value"] for p in leader["parts"] if "value" in p]
    assert values == pytest.approx([by_region.iloc[0], by_region.iloc[0] / by_region.sum() * 100])
    assert by_region.index[0] in leader["parts"][0]["text"]


def test_an_averaged_measure_is_averaged_and_has_no_share_chart(shop) -> None:
    df, _ = shop

    result = view(shop, measure="discount", dimension="region")

    by_region = chart(result, "by_dimension")
    assert by_region["points"][0]["share"] is None
    assert {p["label"]: p["value"] for p in by_region["points"]} == pytest.approx(df.groupby("region")["discount"].mean().to_dict())
    share = chart(result, "share")
    assert share["status"] == "unavailable" and "average" in share["reason"]


def test_an_identifier_can_be_counted_as_how_many_different(shop) -> None:
    df, _ = shop
    option = next(m for m in view(shop)["catalog"]["measures"] if m["aggregate"] == "distinct" and m["column"] == "customer_id")

    result = view(shop, measure=option["column"], dimension="region")

    assert {p["label"]: p["value"] for p in chart(result, "by_dimension")["points"]} == df.groupby("region")["customer_id"].nunique().to_dict()


def test_the_weekday_chart_is_the_average_per_day_not_a_total(shop) -> None:
    df, _ = shop
    daily = df.assign(day=pd.to_datetime(df["order_date"])).groupby("day")["sales"].sum()
    expected = daily.groupby(daily.index.dayofweek).mean()

    points = {p["label"]: p["value"] for p in chart(view(shop), "weekday")["points"]}

    names = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
    assert points == pytest.approx({names[d]: v for d, v in expected.items()})


def test_stacked_series_add_up_to_the_monthly_totals(shop) -> None:
    df, _ = shop
    stacked = chart(view(shop, dimension="region"), "stacked")

    totals = np.sum([s["values"] for s in stacked["series"]], axis=0)
    monthly = df.assign(month=df["order_date"].str[:7]).groupby("month")["sales"].sum()
    assert dict(zip(stacked["months"], totals)) == pytest.approx(monthly.to_dict())


def test_a_chart_that_cannot_be_drawn_says_why_instead_of_inventing_points(shop) -> None:
    result = view(shop, filters={"date": {"from": "2024-03-01", "to": "2024-03-07"}})

    trend, weekday = chart(result, "trend"), chart(result, "weekday")
    assert trend["status"] == "unavailable" and "two months" in trend["reason"]
    assert weekday["status"] == "unavailable" and "days" in weekday["reason"]
    assert "points" not in trend and "points" not in weekday


def test_filters_that_remove_every_row_say_so(shop) -> None:
    result = view(shop, filters={"date": {"from": "2030-01-01", "to": "2030-01-31"}})

    assert result["summary"]["rows_used"] == 0
    assert result["charts"] == [] and result["callouts"] == []
    assert "No rows pass" in result["empty"]
    assert all(t["value"] is None for t in result["kpis"])


@pytest.mark.parametrize(
    "payload",
    [
        {"filters": {"categories": {"order_id": ["7000"]}}},  # an identifier is not a slicer
        {"filters": {"categories": {"nonsense": ["x"]}}},
        {"filters": {"date": {"from": "not a date"}}},
        {"filters": {"date": {"from": "2024-05-01", "to": "2024-04-01"}}},
        {"filters": {"categories": {"region": [str(i) for i in range(60)]}}},
        {"measure": "nonsense"},
        {"dimension": "sales"},
    ],
)
def test_a_request_the_dashboard_cannot_honour_is_refused_with_a_reason(shop, payload) -> None:
    with pytest.raises(StudioError):
        view(shop, **payload)


def test_the_view_is_valid_json_whatever_the_data(shop) -> None:
    # JSON has no NaN or infinity: an empty month or a zero denominator must come out as null
    json.dumps(view(shop), allow_nan=False)
    json.dumps(view(shop, filters={"categories": {"region": ["East"]}, "date": {"from": "2024-02-01", "to": "2024-02-20"}}), allow_nan=False)


def test_the_scatter_is_drawn_only_for_a_pair_that_passed_the_statistical_checks(shop) -> None:
    df, execution = shop
    result = build_view(execution.result.dataset_profile, execution.analysed_dataframe, execution.result.kpi_report, None, {})

    scatter = chart(result, "scatter")
    assert scatter["status"] == "unavailable" and "passed the statistical checks" in scatter["reason"]


def test_without_a_date_column_there_is_no_trend_and_no_comparison() -> None:
    df = pd.DataFrame({"region": np.array(["N", "S", "E"])[np.arange(90) % 3], "segment": np.array(["a", "b"])[np.arange(90) % 2],
                       "sales": np.arange(90) * 10.0 + 100, "quantity": np.arange(90) % 7 + 1, "order_id": np.arange(90) + 500})
    execution = PowerPilotIntelligencePipeline().execute(df, dataset_name="nodate.csv")

    result = build_view(execution.result.dataset_profile, execution.analysed_dataframe, execution.result.kpi_report, None, {})

    assert result["catalog"]["date"] is None
    assert chart(result, "trend")["status"] == "unavailable"
    assert all(t["compare"] is None and t["spark"] == [] for t in result["kpis"])
    with pytest.raises(StudioError, match="no date column"):
        build_view(execution.result.dataset_profile, execution.analysed_dataframe, execution.result.kpi_report, None, {"filters": {"date": {"from": "2024-01-01"}}})


def test_slicers_prefer_evenly_spread_columns_over_near_constant_ones() -> None:
    n = 240
    df = pd.DataFrame({
        "tier": np.where(np.arange(n) % 40 == 0, "Gold", np.where(np.arange(n) % 40 == 1, "Silver", "Basic")),  # 95% one value: a poor slicer
        "channel": np.array(["Store", "Web", "Phone", "Partner"])[np.arange(n) % 4],  # even: a good one
        "sales": np.arange(n) * 3.0 + 50, "quantity": np.arange(n) % 6 + 1, "order_id": np.arange(n) + 900,
        "order_date": (pd.Timestamp("2024-01-01") + pd.to_timedelta(np.arange(n), unit="D")).strftime("%Y-%m-%d"),
    })
    execution = PowerPilotIntelligencePipeline().execute(df, dataset_name="flags.csv")

    result = build_view(execution.result.dataset_profile, execution.analysed_dataframe, execution.result.kpi_report, None, {})

    slicers = [s["column"] for s in result["catalog"]["slicers"]]
    assert slicers.index("channel") < slicers.index("tier")
    assert result["applied"]["dimension"] == "channel"  # and the default breakdown follows the same ranking


def test_the_concentration_sentence_agrees_in_number(shop) -> None:
    df, execution = shop
    one = build_view(execution.result.dataset_profile, execution.analysed_dataframe, execution.result.kpi_report, None,
                     {"dimension": "region", "filters": {"categories": {"segment": ["Retail"]}}})

    texts = ["".join(p.get("text", "") for p in c["parts"]) for c in one["callouts"] if c["id"] == "concentration"]
    assert all("top 1 of" not in t for t in texts)


def test_no_biggest_contributor_sentence_when_a_filter_leaves_one_group(shop) -> None:
    # filtered to one region, "the biggest region" and "100% of the total" would say nothing
    result = view(shop, dimension="region", filters={"categories": {"region": ["North"]}})

    ids = {c["id"] for c in result["callouts"]}
    assert not ids & {"leader", "concentration", "gap"}
    assert "latest" in ids  # the callouts that do not depend on comparing groups remain
    assert chart(result, "share")["status"] == "ok"  # and the share chart moves on to another column with a few values (segment)
