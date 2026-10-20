"""A domain plugin that stands behind only a KPI or two is topped up with generic per-column KPIs, after its own and never more than the cap."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from app.common.enums import DatasetDomain, Priority
from app.core.config import Settings
from app.intelligence.kpi.candidate import KPICandidate
from app.intelligence.kpi.ir import Measure, Op, total
from app.intelligence.kpi_engine import KPIEngine
from app.intelligence.kpi.plugins import KPI_RECOMMENDATION_REGISTRY

from tests.kpi.nonsense_data import profiled


@pytest.fixture(scope="module")
def table():
    rng = np.random.default_rng(5)
    n = 300
    df = pd.DataFrame(
        {
            "visit": [f"V{i:04d}" for i in range(n)],
            "ward": rng.choice(["A", "B", "C", "D"], n),
            "date": pd.date_range("2024-01-01", periods=n).strftime("%Y-%m-%d"),
            "fee": rng.integers(100, 900, n).astype(float),
            "medicines": rng.integers(1, 12, n),
            "tests": rng.integers(0, 6, n),
            "bill": rng.uniform(200, 5000, n).round(2),
            "stay_days": rng.integers(1, 15, n),
            "beds": rng.integers(1, 30, n) * 1.5,
            "waiting": rng.uniform(5, 120, n).round(1),
            "rating": rng.integers(1, 6, n),
            "visits_count": rng.integers(1, 20, n),
            "refunds": rng.uniform(0, 300, n).round(2),
            "tips": rng.uniform(0, 80, n).round(2),
        }
    )
    profile, entities = profiled(df, "clinic.csv")
    profile.detected_domain = DatasetDomain.HEALTHCARE
    return df, profile, entities


class Plugin:
    target_domain = DatasetDomain.HEALTHCARE

    def __init__(self, columns):
        self.columns = columns

    def recommend(self, *args, **kwargs):
        return tuple(
            KPICandidate(f"Domain {c}", Priority.CRITICAL, 0.9, "domain", total(c), question="q?") for c in self.columns
        )


def engine_with(*columns):
    engine = KPIEngine()
    engine._plugins[DatasetDomain.HEALTHCARE] = Plugin(columns)
    return engine


def run(table, *columns):
    df, profile, entities = table
    return engine_with(*columns).recommend(profile, entities=entities, df=df)


def test_a_thin_plugin_is_topped_up_with_generic_kpis_after_its_own(table) -> None:
    report = run(table, "fee")
    names = [k.name for k in report.all_kpis]
    assert names[0] == "Domain fee" and not report.all_kpis[0].generic
    generic = [k for k in report.all_kpis if k.generic]
    assert generic and all(report.all_kpis.index(k) > 0 for k in generic)
    assert [k.generic for k in report.all_kpis] == sorted((k.generic for k in report.all_kpis))  # every domain KPI before every generic one
    assert report.primary_kpis[0].name == "Domain fee"


def test_a_generic_kpi_says_why_it_is_there_in_its_trace(table) -> None:
    report = run(table, "fee")
    generic = next(k for k in report.all_kpis if k.generic)
    note = generic.trace.notes[-1]
    assert note.code == "fallback.generic" and note.params == {"domain": "healthcare", "found": 1}
    assert "found only 1" in note.text


def test_generic_kpis_never_repeat_one_the_domain_already_shows(table) -> None:
    report = run(table, "fee", "bill")
    exprs = [k.expression for k in report.all_kpis]
    assert len(exprs) == len(set(exprs))
    assert not any(k.generic and k.formula in ("SUM('clinic'[fee])", "SUM('clinic'[bill])") for k in report.all_kpis)


def test_the_number_of_generic_kpis_is_capped_and_the_best_ranked_are_kept(table, monkeypatch) -> None:
    from app.core import config

    uncapped = [k.name for k in run(table, "fee").all_kpis if k.generic]
    assert len(uncapped) > 3
    monkeypatch.setattr(config.get_settings(), "max_generic_kpis", 3)
    capped = [k.name for k in run(table, "fee").all_kpis if k.generic]
    assert capped == uncapped[:3]


def test_a_plugin_with_enough_kpis_is_left_alone(table) -> None:
    report = run(table, "fee", "bill", "medicines")
    assert len(report.all_kpis) == 3 and not any(k.generic for k in report.all_kpis)


def test_a_plugin_that_finds_nothing_is_replaced_entirely_as_before(table) -> None:
    report = run(table)
    assert report.all_kpis and not any(k.generic for k in report.all_kpis)
    assert len(report.all_kpis) > Settings().max_generic_kpis  # the old behaviour: every numeric column, no cap


def test_every_generic_kpi_passed_both_gates_like_any_other(table) -> None:
    report = run(table, "fee")
    for k in report.all_kpis:
        assert k.verified and k.sensible and k.trace is not None
    # a rating is averaged, never summed, even when it arrives through the generic top-up
    assert not any(k.formula == "SUM('clinic'[rating])" for k in report.all_kpis)


def test_the_top_up_applies_to_every_real_domain_plugin() -> None:
    domains = {getattr(cls, "target_domain", None) for cls in KPI_RECOMMENDATION_REGISTRY}
    assert {d for d in DatasetDomain if d is not DatasetDomain.UNKNOWN} <= domains


def test_a_duplicate_generic_candidate_is_not_verified_at_all(table) -> None:
    """It would cost a verification (and, live, a query to Power BI's engine) whose result is thrown away."""
    from unittest import mock

    from app.intelligence import kpi_engine

    seen: list[str] = []
    real = kpi_engine.verify

    def spy(expr, df, table_name, *args, **kwargs):
        seen.append(repr(expr))
        return real(expr, df, table_name, *args, **kwargs)

    with mock.patch.object(kpi_engine, "verify", spy):
        run(table, "fee")
    assert seen.count(repr(total("fee"))) == 1  # the domain's own; the generic "Total Fee" was dropped before verification
