"""The dataset service a request should use: the process-wide one, seen through the caller's owner id."""
from fastapi import Depends

from app.core.access import current_owner
from app.datasets.service import DatasetService, get_dataset_service


def owner_scoped_service(
    base: DatasetService = Depends(get_dataset_service),
    owner: str = Depends(current_owner),
) -> DatasetService:
    """Every route that touches a dataset depends on this, never on ``get_dataset_service`` directly (a test fails if one does)."""
    return base.for_owner(owner)
