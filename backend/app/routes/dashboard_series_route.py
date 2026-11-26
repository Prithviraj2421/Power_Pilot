"""The values behind a recommended chart, computed from the dataset's cleaned data."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.datasets.service import DatasetService
from app.datasets.scoped import owner_scoped_service
from app.intelligence.dashboard.series import build_series

router = APIRouter(prefix="/api/v1/datasets", tags=["Dashboard"])


@router.get("/{dataset_id}/widgets/{widget_id}/series")
def widget_series(dataset_id: str, widget_id: str, service: DatasetService = Depends(owner_scoped_service)):
    """The chart's points, aggregated the way the measure allows (sum, average or latest value), with the rows used.

    ``status`` is ``ok``, or ``refused`` / ``unavailable`` / ``unsupported`` with a plain-words ``reason``: no value is ever made up.
    """
    analysis = service.get_analysis(dataset_id)
    report = analysis.result.dashboard_report
    widgets = [w for tab in (report.tabs if report else ()) for w in tab.widgets]
    widget = next((w for w in widgets if w.widget_id == widget_id), None)
    if widget is None:
        raise HTTPException(status_code=404, detail=f"No widget '{widget_id}' in this dataset's dashboard.")
    return {"status": "success", "series": build_series(widget, analysis.result.dataset_profile, service.kpi_frame(analysis))}
