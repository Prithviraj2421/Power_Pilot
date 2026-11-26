"""Explain a KPI, take a person's verdict on it, and rebuild it with the column they say is right.

Everything is read from the stored analysis (its KPI traces) and the frame the KPIs were verified on, so the card, the spot
check and the fix all talk about the same KPI the person sees. A fix is stored with the dataset and the analysis is re-run
with it, so it survives a cache drop and a restart; the Power BI apply flow then picks the fixed KPI up by id unchanged.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

import pandas as pd
from fastapi import Depends

from app.datasets.service import (
    DatasetAnalysis,
    DatasetNotFoundError,
    DatasetService,
    InvalidDatasetError,
)
from app.datasets.scoped import owner_scoped_service
from app.intelligence.explain.card import build_card, rows_page, value_kind
from app.intelligence.explain.format import detect_currency
from app.intelligence.explain.rephrase import CardRephraser
from app.intelligence.kpi.additivity import AdditivityInfo, is_calendar_date
from app.intelligence.kpi.column_resolver import ColumnResolver, table_for
from app.intelligence.kpi.keys import kpi_key
from app.intelligence.kpi.usefulness import main_dimension
from app.intelligence.kpi.transform import substitute_column
from app.intelligence.kpi.verification import basis_text, verify
from app.models.kpi_recommendation import KPIRecommendation

ANSWERS = ("yes", "no", "dont_know")
LANGUAGES = ("en", "hi", "mr")


class KpiNotFoundError(DatasetNotFoundError):
    """No KPI with that id in the dataset's analysis."""


def make_id(dataset_id: str, key: str) -> str:
    return f"{dataset_id}:{key}"


class KpiService:
    def __init__(self, datasets: DatasetService, rephraser: Optional[CardRephraser] = None) -> None:
        self._datasets = datasets
        self._rephraser = rephraser or CardRephraser()

    # -- lookup -----------------------------------------------------------------------------------------------------

    def _find(self, analysis: DatasetAnalysis, kpi_id: str) -> KPIRecommendation:
        dataset_id = analysis.dataset_id
        key = kpi_id[len(dataset_id) + 1 :] if kpi_id.startswith(f"{dataset_id}:") else kpi_id
        report = analysis.result.kpi_report
        # a KPI that is shown wins over a rejected one of the same name (an original that was rewritten)
        for pool in (report.all_kpis, report.rejected_kpis):
            for kpi in pool:
                if kpi_key(kpi.name) == key:
                    return kpi
        raise KpiNotFoundError(f"No KPI '{key}' in dataset '{dataset_id}'.")

    def _context(self, analysis: DatasetAnalysis) -> tuple[pd.DataFrame, Optional[str], Optional[str]]:
        frame = self._datasets.kpi_frame(analysis)
        profile = analysis.result.dataset_profile
        date_column = ColumnResolver(profile, analysis.result.detected_entities).date()
        return frame, date_column, main_dimension(profile, frame)

    # -- the card ---------------------------------------------------------------------------------------------------

    def explain(self, dataset_id: str, kpi_id: str, lang: str = "en", rephrase: bool = True) -> dict[str, Any]:
        if lang not in LANGUAGES:
            raise InvalidDatasetError(f"lang must be one of {', '.join(LANGUAGES)}")
        analysis = self._datasets.get_analysis(dataset_id)
        kpi = self._find(analysis, kpi_id)
        if kpi.trace is None or kpi.expression is None:
            raise InvalidDatasetError("this KPI has no recorded trace to explain")
        frame, date_column, dimension = self._context(analysis)
        columns = [(c.name, c.physical_type) for c in analysis.result.dataset_profile.columns]
        card = build_card(
            kpi_id=make_id(dataset_id, kpi_key(kpi.name)),
            dataset_id=dataset_id,
            kpi=kpi,
            df=frame,
            currency=detect_currency(columns, frame),
            date_column=date_column,
            dimension=dimension,
            lang=lang,
        )
        if rephrase and self._rephraser.enabled:
            card = self._rephraser.rephrase(card, value_kind(kpi.expression, kpi.trace.additivity), lang)
        check = analysis.record.feedback["spot_checks"].get(kpi.trace.key or kpi_key(kpi.name))
        card["feedback"] = {"spot_check": check["answer"] if check else None}
        return card

    def rows(self, dataset_id: str, kpi_id: str, offset: int = 0, limit: int = 50) -> dict[str, Any]:
        analysis = self._datasets.get_analysis(dataset_id)
        kpi = self._find(analysis, kpi_id)
        if kpi.expression is None:
            raise InvalidDatasetError("this KPI has no expression to list rows for")
        frame, _, _ = self._context(analysis)
        return rows_page(kpi.expression, frame, offset=max(0, offset), limit=max(1, min(limit, 500)))

    # -- spot check -------------------------------------------------------------------------------------------------

    def spot_check(self, dataset_id: str, kpi_id: str, answer: str) -> dict[str, Any]:
        if answer not in ANSWERS:
            raise InvalidDatasetError(f"answer must be one of {', '.join(ANSWERS)}")
        analysis = self._datasets.get_analysis(dataset_id)
        kpi = self._find(analysis, kpi_id)
        key = kpi.trace.key if kpi.trace and kpi.trace.key else kpi_key(kpi.name)
        self._datasets.record_spot_check(
            dataset_id, key, {"answer": answer, "at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "kpi": kpi.name}
        )
        out: dict[str, Any] = {"status": "success", "kpi_id": make_id(dataset_id, kpi_key(kpi.name)), "answer": answer}
        if answer == "no":
            out["alternatives"] = self.alternatives(kpi)
        return out

    @staticmethod
    def alternatives(kpi: KPIRecommendation) -> list[dict[str, Any]]:
        """Other columns each role could use, from the trace, with whether PowerPilot would refuse to add them up."""
        out = []
        for decision in (kpi.trace.roles if kpi.trace else ()):
            options = [
                {"column": c.column, "reason": c.rejected.text, "refused": c.rejected.code == "skip.not_summable"}
                for c in decision.considered
                if c.column != decision.chosen and c.rejected is not None
            ]
            out.append({"role": decision.role, "chosen": decision.chosen, "options": options})
        return out

    # -- fix --------------------------------------------------------------------------------------------------------

    def fix(self, dataset_id: str, kpi_id: str, role: str, column: str, force: bool = False) -> dict[str, Any]:
        """Rebuild the KPI with ``column`` for ``role``, through both gates. Not applied if it fails one, unless ``force``
        (which only overrides the sensibility gate; a column that cannot be calculated is never applied)."""
        analysis = self._datasets.get_analysis(dataset_id)
        kpi = self._find(analysis, kpi_id)
        trace = kpi.trace
        decision = next((d for d in (trace.roles if trace else ()) if d.role == role and d.chosen), None)
        if decision is None:
            known = ", ".join(d.role for d in (trace.roles if trace else ()) if d.chosen) or "none"
            raise InvalidDatasetError(f"this KPI has no role '{role}' (its roles: {known})")
        frame, date_column, _ = self._context(analysis)
        if column not in frame.columns:
            raise InvalidDatasetError(f"the dataset has no column '{column}'")
        if column == decision.chosen:
            return {"status": "success", "applied": False, "reason": f"'{column}' is already the column used for the {role}."}

        profile = analysis.result.dataset_profile
        additivity: dict[str, AdditivityInfo] = {c.name: c.additivity for c in profile.columns if c.additivity is not None}
        rebuilt = substitute_column(kpi.expression, decision.chosen, column)
        basis = basis_text("source" if analysis.record.verify_on == "source" else "analysed")
        last_value_date = date_column if date_column in frame.columns and is_calendar_date(frame[date_column]) else None
        verdict = verify(rebuilt, frame, table_for(profile), basis, additivity=additivity, date_column=last_value_date)
        if not verdict.verified:
            return {"status": "success", "applied": False, "can_force": False, "reason": f"'{column}' cannot be used here: {verdict.note}."}
        if not verdict.sensible and not force:
            return {
                "status": "success",
                "applied": False,
                "can_force": True,
                "reason": "; ".join(p.text for p in verdict.problems),
                "problems": [p.to_dict() for p in verdict.problems],
                "hint": "Send force=true to use it anyway.",
            }

        key = trace.key or kpi_key(kpi.name)
        feedback = analysis.record.feedback
        why = "; ".join(p.text for p in verdict.problems)
        feedback["kpi_fixes"].setdefault(key, {})[role] = {"column": column, "force": bool(force and not verdict.sensible), "why": why}
        updated = self._datasets.set_feedback(dataset_id, feedback)
        fixed = next((k for k in updated.result.kpi_report.all_kpis if (k.trace and k.trace.key == key)), None)
        return {
            "status": "success",
            "applied": True,
            "kpi_id": make_id(dataset_id, kpi_key(fixed.name)) if fixed else None,
            "kpi": fixed,
            "dataset": updated.record.to_dict(),
            "result": updated.result,
        }


def get_kpi_service(datasets: DatasetService = Depends(owner_scoped_service)) -> KpiService:
    """The KPI explanation service for this request: it only sees the caller's own datasets."""
    return KpiService(datasets)
