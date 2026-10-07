from typing import Optional

import pandas as pd

from app.common.enums import DatasetDomain, Priority
from app.core.config import get_settings
from app.intelligence.kpi.additivity import Additivity, is_calendar_date
from app.intelligence.kpi.base_kpi_plugin import BaseKPIPlugin
from app.intelligence.kpi.candidate import KPICandidate
from app.intelligence.kpi.column_resolver import ColumnResolver
from app.intelligence.kpi.ir import Measure, Op, average, latest_total, total
from app.models.business_profile import BusinessProfile
from app.models.data_intelligence_models import DataIntelligenceReport
from app.models.dataset_profile import DatasetProfile
from app.models.detected_entity import DetectedEntity
from app.models.relationship_models import RelationshipReport


def _words(column: str) -> str:
    return column.replace("_", " ").strip()


def _title(column: str, prefix: str) -> str:
    words = _words(column).title()
    return words if words.lower().startswith(prefix.lower()) else f"{prefix} {words}"


class FallbackKPIPlugin(BaseKPIPlugin):
    """
    Fallback KPI plugin for UNKNOWN or unclassified domains.

    Proposes one KPI per numeric quantity column, aggregated the way that column can be aggregated (never a SUM of a
    price, a rate or a phone number; a stock is totalled across items on the latest date), or a row count when the
    dataset has none. It states no benchmarks: it knows nothing about the domain.
    """

    target_domain = DatasetDomain.UNKNOWN

    def recommend(
        self,
        dataset_profile: DatasetProfile,
        business_profile: Optional[BusinessProfile] = None,
        intelligence_report: Optional[DataIntelligenceReport] = None,
        relationship_report: Optional[RelationshipReport] = None,
        entities: Optional[list[DetectedEntity]] = None,
        df: Optional[pd.DataFrame] = None,
    ) -> tuple[KPICandidate, ...]:
        r = ColumnResolver(dataset_profile, entities)
        by_name = {c.name: c for c in dataset_profile.columns}
        floor = get_settings().additivity_min_confidence
        date_column = r.date()
        if date_column and (df is None or date_column not in df.columns or not is_calendar_date(df[date_column])):
            date_column = None  # month names or quarters are not a time axis: no "latest" to take

        kpis: list[KPICandidate] = []
        for column in r.measures():
            info = by_name[column].additivity
            sure = info is not None and info.confidence >= floor
            klass = info.klass if sure else Additivity.ADDITIVE
            if klass is Additivity.IDENTIFIER:
                continue  # a label: there is nothing to add up or average
            r.record_listed("measure", column)
            high = Priority.HIGH if not kpis else Priority.MEDIUM
            if klass is Additivity.NON_ADDITIVE:
                expression, name = average(column), _title(column, "Average")
                question = f"On average, what is the {_words(column)}?"
                reason = f"'{column}' is a per-item value, so it is averaged, never added up."
                impact = f"Shows the typical {_words(column)}."
            elif klass is Additivity.SEMI_ADDITIVE and date_column:
                expression, name = latest_total(column, date_column), f"Latest {_words(column).title()}"
                question = f"How much {_words(column)} is there as of the latest {_words(date_column)}?"
                reason = f"'{column}' is a level over time: it is added across items on the latest '{date_column}' that has a value."
                impact = f"Shows the current {_words(column)}."
            else:
                expression, name = total(column), _title(column, "Total")
                question = f"What is the total {_words(column)}?"
                reason = f"Numeric measure column '{column}' detected."
                impact = f"Measures aggregate sum of {column}."
            kpis.append(
                KPICandidate(
                    name=name,
                    priority=high,
                    confidence=0.75,
                    reason=reason,
                    expression=expression,
                    business_impact=impact,
                    question=question,
                    roles=r.roles_for(column),
                )
            )

        if not kpis:
            kpis.append(
                KPICandidate(
                    name="Total Record Count",
                    priority=Priority.HIGH,
                    confidence=0.90,
                    reason="Dataset row count metric.",
                    expression=Measure(Op.COUNT),
                    business_impact="Measures total dataset row count.",
                    question="How many records (rows) are there?",
                )
            )

        return tuple(kpis)
