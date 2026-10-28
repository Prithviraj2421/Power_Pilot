"""Regression tests: no deprecated pandas / Starlette API in code we own (CI runs warnings as errors for these)."""
import warnings
from pathlib import Path

import pandas as pd

from app.intelligence.data.plugins.patterns_plugin import PatternsPlugin
from app.models.dataset_profile import DatasetProfile


def test_patterns_plugin_selects_text_columns_without_a_pandas4_warning() -> None:
    df = pd.DataFrame({
        "category": ["A", "B", "A", "B", "A", "B"] * 5,
        "revenue": list(range(30)),
    })
    profile = DatasetProfile(dataset_name="x.csv", total_rows=len(df), total_columns=2)

    with warnings.catch_warnings():
        warnings.simplefilter("error", category=pd.errors.Pandas4Warning)
        PatternsPlugin().analyze(df, profile)


def test_patterns_plugin_still_reads_string_and_category_columns() -> None:
    # a high-cardinality column must still be found, whether it is a str or a category column
    values = [f"v{i % 60}" for i in range(400)]
    for dtype in ("str", "category"):
        df = pd.DataFrame({"code": pd.Series(values, dtype=dtype), "n": range(400)})
        profile = DatasetProfile(dataset_name="x.csv", total_rows=len(df), total_columns=2)
        found = PatternsPlugin().analyze(df, profile)
        assert any(p.pattern_type == "High Cardinality" for p in found), dtype


def test_routes_do_not_name_the_deprecated_422_constant() -> None:
    # a source scan: the 422 branches only run on a bad report, and the warning does not reach a test as an error through TestClient
    root = Path(__file__).resolve().parents[2] / "app"
    offenders = [str(p) for p in root.rglob("*.py") if "HTTP_422_UNPROCESSABLE_ENTITY" in p.read_text(encoding="utf-8")]
    assert offenders == []


def test_statistics_plugin_selects_text_columns_without_a_pandas4_warning() -> None:
    from app.intelligence.data.plugins.statistics_plugin import StatisticsPlugin

    df = pd.DataFrame({"category": ["A", "B", "A", "B"] * 5, "revenue": list(range(20))})
    profile = DatasetProfile(dataset_name="x.csv", total_rows=len(df), total_columns=2)

    with warnings.catch_warnings():
        warnings.simplefilter("error", category=pd.errors.Pandas4Warning)
        StatisticsPlugin().analyze(df, profile)
