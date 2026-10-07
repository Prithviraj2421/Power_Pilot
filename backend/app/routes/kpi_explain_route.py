"""Explain a KPI, check it, and fix it: the trust loop around a verified KPI."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field

from app.common.logger import get_logger
from app.intelligence.explain.service import KpiService, get_kpi_service

router = APIRouter(prefix="/api/v1/datasets", tags=["KPI Explanation"])
logger = get_logger("KpiExplainRoute")


@router.get("/{dataset_id}/kpis/{kpi_id}/explain")
def explain_kpi(
    dataset_id: str,
    kpi_id: str,
    lang: Literal["en", "hi", "mr"] = Query("en"),
    rephrase: bool = Query(True, description="Reword in plain language when an AI model is configured (numbers re-checked)."),
    service: KpiService = Depends(get_kpi_service),
):
    """The explanation card: what the KPI answers, how it was worked out, your own rows behind it, why these columns,
    what was left out, one fact to check from memory, how sure we are, and the DAX in plain words. Built from the
    KPI's recorded decision trace; nothing in it is written after the fact."""
    return {"status": "success", "card": service.explain(dataset_id, kpi_id, lang, rephrase)}


@router.get("/{dataset_id}/kpis/{kpi_id}/rows")
def kpi_rows(
    dataset_id: str,
    kpi_id: str,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=500),
    service: KpiService = Depends(get_kpi_service),
):
    """Page through the rows of your data that went into this KPI."""
    return {"status": "success", **service.rows(dataset_id, kpi_id, offset, limit)}


class SpotCheckRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answer: Literal["yes", "no", "dont_know"]


@router.post("/{dataset_id}/kpis/{kpi_id}/spot-check")
def spot_check(
    dataset_id: str,
    kpi_id: str,
    request: SpotCheckRequest,
    service: KpiService = Depends(get_kpi_service),
):
    """Your answer to the spot-check. On "no" the response lists the other columns each role could use."""
    return service.spot_check(dataset_id, kpi_id, request.answer)


class FixRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: str = Field(min_length=1, max_length=100, description="a role from the KPI's trace, e.g. 'revenue'")
    column: str = Field(min_length=1, max_length=300)
    force: bool = False


@router.post("/{dataset_id}/kpis/{kpi_id}/fix")
def fix_kpi(
    dataset_id: str,
    kpi_id: str,
    request: FixRequest,
    service: KpiService = Depends(get_kpi_service),
):
    """Rebuild the KPI with your column. It passes both gates (calculated correctly, makes sense) or it is not applied;
    a choice that fails the sensibility gate is applied only with force=true. Fixes are stored with the dataset."""
    outcome = service.fix(dataset_id, kpi_id, request.role, request.column, request.force)
    logger.info(f"Fix for {kpi_id} ({request.role} -> {request.column}): applied={outcome.get('applied')}")
    return outcome
