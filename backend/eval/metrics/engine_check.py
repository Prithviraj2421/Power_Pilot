"""How many bad measures would be written into a Power BI model with and without the engine check (`disagreement()` in the live write-back).

SIMULATED ENGINE. No Power BI Desktop is attached to this benchmark. The "engine" is `tests/powerbi_live/fake_connector.FakeConnector`, whose DAX evaluator
is the independent oracle, run on a table that has been made to differ from the one PowerPilot analysed. The guard under test is the product's own
(`app.intelligence.kpi.dax_executor.disagreement`, called through the same executor adapter the live service uses). What this shows is that the guard refuses a
measure whenever the engine's number differs, for the divergences below; it says nothing about how often a real Power BI differs. Real-engine numbers belong to
the manual run in docs/powerbi-external-tool.md.

Divergences (the table the engine sees, compared with the cleaned table the KPI value was computed on):
- control:        identical (a correct engine): nothing may be refused
- blank_as_zero:  blanks read as 0 in numeric columns (a wrong blank semantics)
- stale_rows:     the last 2% of rows (at least one) are missing (a refresh between analysis and write-back)
- raw_upload:     the file as uploaded, before cleaning (a model that holds the raw typed data)
"""

from __future__ import annotations

from typing import Any, Callable

import pandas as pd

from app.intelligence.kpi.column_resolver import table_for
from app.intelligence.kpi.dax_executor import disagreement
from app.powerbi_live.service import _EngineExecutor
from eval.common import close
from tests.powerbi_live.fake_connector import FakeConnector


def _blank_as_zero(cleaned: pd.DataFrame, raw: pd.DataFrame) -> pd.DataFrame:
    out = cleaned.copy()
    numeric = out.select_dtypes(include=["number"]).columns
    out[numeric] = out[numeric].fillna(0)
    return out


def _stale_rows(cleaned: pd.DataFrame, raw: pd.DataFrame) -> pd.DataFrame:
    return cleaned.iloc[: len(cleaned) - max(1, int(len(cleaned) * 0.02))].copy()


DIVERGENCES: dict[str, Callable[[pd.DataFrame, pd.DataFrame], pd.DataFrame]] = {
    "control": lambda cleaned, raw: cleaned.copy(),
    "blank_as_zero": _blank_as_zero,
    "stale_rows": _stale_rows,
    "raw_upload": lambda cleaned, raw: raw.copy(),
}


def engine_rows(dataset_id: str, run: Any, raw: pd.DataFrame) -> list[dict]:
    result = run.result
    cleaned = run.analysed if run.analysed is not None else run.cleaned  # the table the KPI values were computed on
    table = table_for(result.dataset_profile)
    rows = []
    for name, diverge in DIVERGENCES.items():
        engine_table = diverge(cleaned, raw)
        connector = FakeConnector({table: engine_table})
        for kpi in result.kpi_report.all_kpis:
            if not kpi.formula or kpi.computed_value is None:
                continue
            executor = _EngineExecutor(connector)
            problem = disagreement(kpi.computed_value, kpi.formula, table, pd.DataFrame(), executor)
            engine_value = executor.value
            differs = engine_value is None or not close(kpi.computed_value, engine_value, 1e-6)
            rows.append(
                {
                    "dataset": dataset_id,
                    "divergence": name,
                    "kpi": kpi.name,
                    "reported": kpi.computed_value,
                    "engine_value": engine_value,
                    "engine_differs": differs,
                    "refused": problem is not None,
                    "wrong_written_with_check": differs and problem is None,
                }
            )
    return rows


def summarize(rows: list[dict]) -> list[dict]:
    frame = pd.DataFrame(rows)
    out = []
    for name in DIVERGENCES:
        part = frame[frame["divergence"] == name]
        out.append(
            {
                "divergence": name,
                "kpis": len(part),
                "wrong_without_check": int(part["engine_differs"].sum()),
                "wrong_with_check": int(part["wrong_written_with_check"].sum()),
                "refused": int(part["refused"].sum()),
                "refused_but_engine_agreed": int((part["refused"] & ~part["engine_differs"]).sum()),
            }
        )
    return out
