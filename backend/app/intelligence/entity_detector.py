"""
Entity Detector module facade for PowerPilot.

Analyzes column profiles and raw DataFrames to identify business entities
such as Customer, Product, Revenue, Profit, Cost, Quantity, Date, Region, Employee,
and Identifier.
"""

from typing import Optional

import pandas as pd

from app.common.enums import SemanticType
from app.core.config import get_settings
from app.intelligence.ambiguity import Candidate, is_ambiguous
from app.intelligence.entity.base_entity_detector import BaseEntityDetector
from app.intelligence.entity.detectors import ENTITY_DETECTOR_REGISTRY
from app.models.dataset_profile import DatasetProfile
from app.models.detected_entity import DetectedEntity
from app.models.entity_detection_result import EntityDetectionResult


class EntityDetector:
    """
    Facade orchestrating semantic entity detection across dataset columns.

    Evaluates registered entity detector plugins for each column profile,
    selects the highest confidence prediction exceeding the minimum threshold,
    updates column profiles, and returns a list of DetectedEntity objects.
    """

    _MIN_CONFIDENCE_THRESHOLD: float = 0.35

    def __init__(self) -> None:
        """Initialize all registered entity detector plugins."""
        self._detectors: list[BaseEntityDetector] = [
            detector_cls() for detector_cls in ENTITY_DETECTOR_REGISTRY
        ]
        settings = get_settings()
        self._ambiguity = {
            "threshold": settings.ambiguity_threshold,
            "margin": settings.ambiguity_margin,
            "floor": max(settings.ambiguity_floor, self._MIN_CONFIDENCE_THRESHOLD),
        }

    def detect(
        self,
        profile: DatasetProfile,
        df: Optional[pd.DataFrame] = None,
    ) -> list[DetectedEntity]:
        """
        Detect semantic business entities for all columns in a DatasetProfile.

        Parameters
        ----------
        profile : DatasetProfile
            The dataset profile produced by the Schema Analyzer.
        df : Optional[pd.DataFrame]
            Optional raw DataFrame for deep sample value inspection.

        Returns
        -------
        list[DetectedEntity]
            List of detected semantic entities with confidence scores and evidence.
        """
        detected_entities: list[DetectedEntity] = []

        for column in profile.columns:
            series = df[column.name] if df is not None and column.name in df.columns else None

            ranked = self._rank_column_entities(column, series)
            best_result: Optional[EntityDetectionResult] = ranked[0] if ranked else None
            column.candidates = [Candidate(r.semantic_type.value, r.confidence).to_dict() for r in ranked[:2]]
            column.ambiguous = is_ambiguous([Candidate(r.semantic_type.value, r.confidence) for r in ranked[:2]], **self._ambiguity)

            if best_result and best_result.confidence >= self._MIN_CONFIDENCE_THRESHOLD:
                column.semantic_type = best_result.semantic_type
                column.confidence = best_result.confidence
                column.metadata["entity_evidence"] = list(best_result.evidence)

                detected_entities.append(
                    DetectedEntity(
                        column_name=column.name,
                        entity_type=best_result.semantic_type.value,
                        confidence=best_result.confidence,
                        reason=best_result.reason,
                    )
                )
            else:
                column.semantic_type = SemanticType.UNKNOWN
                column.ambiguous = False  # nothing matched well enough to ask about

        return detected_entities

    def _detect_column_entity(
        self,
        column,
        series: Optional[pd.Series],
    ) -> Optional[EntityDetectionResult]:
        """The single best reading of a column (see ``_rank_column_entities`` for the runner-up too)."""
        ranked = self._rank_column_entities(column, series)
        return ranked[0] if ranked else None

    def _rank_column_entities(
        self,
        column,
        series: Optional[pd.Series],
    ) -> list[EntityDetectionResult]:
        """
        Run all detectors on a single column and select the highest confidence match.

        Parameters
        ----------
        column : ColumnProfile
            The column profile.
        series : Optional[pd.Series]
            Series data if available.

        Returns
        -------
        Optional[EntityDetectionResult]
            The best detection result, or None if no detector fired.
        """
        results: list[EntityDetectionResult] = []

        for detector in self._detectors:
            try:
                res = detector.detect(column, series)
                if res is not None:
                    results.append(res)
            except Exception:
                # Individual detector failures should not break the pipeline
                continue

        # One reading per semantic type (the strongest), best first; ties keep detector order.
        best: dict[SemanticType, EntityDetectionResult] = {}
        for result in results:
            if result.semantic_type not in best or result.confidence > best[result.semantic_type].confidence:
                best[result.semantic_type] = result
        return sorted(best.values(), key=lambda r: r.confidence, reverse=True)
