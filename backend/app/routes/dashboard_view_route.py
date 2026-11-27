from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.common.logger import get_logger
from app.datasets.scoped import owner_scoped_service
from app.datasets.service import DatasetService
from app.intelligence.dashboard.studio import StudioError, build_view

router = APIRouter(prefix="/api/v1/datasets", tags=["Dashboard"])
logger = get_logger("DashboardViewRoute")


class DashboardRequest(BaseModel):
    """What the person has chosen on the dashboard. Everything is optional: an empty request is the unfiltered default view."""

    filters: Optional[dict[str, Any]] = Field(None, description='{"date": {"from": "2024-01-01", "to": "2024-03-31"}, "categories": {"Region": ["East"]}}')
    measure: Optional[str] = Field(None, description="The number to chart, one of the catalog's measures.")
    dimension: Optional[str] = Field(None, description="What to split it by, one of the catalog's dimensions.")


@router.post("/{dataset_id}/dashboard")
def dashboard(dataset_id: str, request: DashboardRequest = DashboardRequest(), service: DatasetService = Depends(owner_scoped_service)) -> dict[str, Any]:
    """The interactive dashboard for this dataset: KPI tiles, charts and callouts, all recomputed on the rows that pass the filters.

    Computed on the analysed table (your data as read, nothing filled in), so a number here is a computation on your own values.
    """
    analysis = service.get_analysis(dataset_id)
    try:
        view = build_view(
            analysis.result.dataset_profile,
            service.kpi_frame(analysis),
            analysis.result.kpi_report,
            analysis.result.relationship_report,
            request.model_dump(),
        )
    except StudioError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
    return {"status": "success", "dashboard": view}
