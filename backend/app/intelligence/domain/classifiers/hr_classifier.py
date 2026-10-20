"""
HR: payroll, attendance, recruitment, attrition, training.
"""

from app.common.enums import DatasetDomain, SemanticType
from app.intelligence.domain.vocabulary_classifier import VocabularyDomainClassifier


class HRClassifier(VocabularyDomainClassifier):
    """Domain classifier for the HR domain: it only declares what the domain looks like; scoring is shared (``domain/scoring.py``)."""

    domain = DatasetDomain.HR

    primary_entities = {SemanticType.DATE, SemanticType.EMPLOYEE}
    secondary_entities = {SemanticType.COST, SemanticType.IDENTIFIER, SemanticType.REGION}

    # Whole-token words in column names (CamelCase split, plurals accepted). Generic words that appear in every domain
    # ("source", "medium", "segment", "provider", "position") are deliberately left out.
    keywords = {
        "appraisal", "attendance", "attrition", "benefit", "candidate", "compensation", "ctc", "department", "designation", "emp",
        "empid", "employee", "esi", "headcount", "hire_date", "hr", "hra", "interview", "joining", "leave", "manager", "overtime",
        "payroll", "performance", "pf", "promotion", "recruiter", "reporting", "resignation", "resigned", "salary", "shift",
        "staff", "tenure", "trainer", "training"
    }

    # Words other domains use too, or generic nouns: each counts for half a hit (a lone "balance" or "transaction" proves little).
    weak_keywords = {
        "benefit", "department", "leave", "manager", "performance", "reporting", "shift", "staff", "training"
    }
