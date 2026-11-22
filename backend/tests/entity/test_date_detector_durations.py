"""A number named "time" is a duration, not a date. It used to be offered as a date and turned into a confirm question.

Found with the hospital sample: `time_in_hospital` (values 1, 4, 14: days) came back as a date candidate at 0.4, and PowerPilot asked
"Is `time_in_hospital` a date?" with 1, 4.0 and 14 as the examples.
"""
import pytest

from app.common.enums import PhysicalType, SemanticType
from app.intelligence.entity.detectors.date_detector import DateDetector
from app.models.column_profile import ColumnProfile


def column(name: str, physical_type: PhysicalType) -> ColumnProfile:
    return ColumnProfile(name=name, physical_type=physical_type, nullable=True, unique=False, identifier=False, missing_count=0, unique_count=10)


@pytest.mark.parametrize("name", ["time_in_hospital", "response_time", "Time", "handling_time_minutes"])
@pytest.mark.parametrize("physical_type", [PhysicalType.INTEGER, PhysicalType.FLOAT])
def test_a_number_with_time_in_its_name_is_a_duration_not_a_date(name, physical_type) -> None:
    assert DateDetector().detect(column(name, physical_type)) is None


@pytest.mark.parametrize("name", ["order_date", "Ship Date", "created_at", "timestamp"])
def test_text_dates_are_still_offered_by_name(name) -> None:
    result = DateDetector().detect(column(name, PhysicalType.TEXT))

    assert result is not None and result.semantic_type == SemanticType.DATE


def test_a_real_date_type_is_still_a_date_whatever_the_name() -> None:
    assert DateDetector().detect(column("time_in_hospital", PhysicalType.DATETIME)) is not None
