from typing import Optional

import pandas as pd

from app.common.enums import PhysicalType, SemanticType
from app.common.keyword_match import any_keyword_matches, matched_keywords, split_camel_case
from app.intelligence.entity.base_entity_detector import BaseEntityDetector
from app.models.column_profile import ColumnProfile
from app.models.entity_detection_result import EntityDetectionResult


class RevenueDetector(BaseEntityDetector):
    """
    Detector for REVENUE semantic type.

    A column is revenue because of what it is called. Being a number, or a positive number, says nothing: on the 25 benchmark
    datasets a version that scored any positive numeric column at 0.5 said "revenue" 330 times and was right 9 times. So the name is
    required, and a name that says rate, count, price per item or another measure rules the column out.
    """

    KEYWORDS = {
        "revenue", "sales", "sale", "turnover", "gross", "income", "total_amount", "amount", "amt", "billing", "earnings", "receipts", "gmv",
    }
    # "price" is revenue only when it is a line total ("total price"), never a price per item.
    LINE_TOTAL_WORDS = {"total", "sale", "selling", "net", "line", "extended"}
    # Words that make a name something else: a rate or share, an average, a count, an id, or another measure with its own detector.
    NOT_REVENUE = {
        "rate", "ratio", "pct", "percent", "percentage", "per", "avg", "average", "mean", "margin", "count", "counts", "number", "num",
        "qty", "quantity", "units", "id", "key", "code", "discount", "budget", "cost", "expense", "expenses", "profit", "spend", "unit",
        "list", "category", "type", "growth", "target", "forecast",
    }

    def detect(
        self,
        column: ColumnProfile,
        series: Optional[pd.Series] = None,
    ) -> Optional[EntityDetectionResult]:
        """
        Detect if the column represents a Revenue entity.
        """
        confidence = 0.0
        evidence = []

        name = split_camel_case(column.name).lower()
        says_price = any_keyword_matches(name, {"price"}) and any_keyword_matches(name, self.LINE_TOTAL_WORDS)
        if not (any_keyword_matches(name, self.KEYWORDS) or says_price):
            return None  # nothing in the name says money, and a positive number alone is not evidence
        blocked = matched_keywords(name, self.NOT_REVENUE)
        if blocked and not says_price:
            return None
        confidence += 0.5
        evidence.append(f"Column name '{column.name}' contains revenue keywords.")

        valid_types = {PhysicalType.FLOAT, PhysicalType.INTEGER, PhysicalType.DECIMAL}
        if column.physical_type in valid_types:
            confidence += 0.3
            evidence.append(f"Column physical type is numeric ({column.physical_type.value}).")

            if column.sample_values:
                positive_count = sum(1 for v in column.sample_values if isinstance(v, (int, float)) and v > 0)
                if positive_count > 0:
                    confidence += 0.2
                    evidence.append("Contains positive numeric values typical for revenue.")
        else:
            confidence -= 0.5

        confidence = max(0.0, min(1.0, confidence))

        if confidence >= 0.35:
            return EntityDetectionResult(
                semantic_type=SemanticType.REVENUE,
                confidence=confidence,
                reason="Matches REVENUE criteria based on keywords and numeric properties.",
                evidence=tuple(evidence),
            )

        return None
