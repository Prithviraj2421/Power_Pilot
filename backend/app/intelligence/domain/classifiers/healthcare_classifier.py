"""
HEALTHCARE: OPD registers, admissions, pharmacy, lab results, vitals.
"""

from app.common.enums import DatasetDomain, SemanticType
from app.intelligence.domain.vocabulary_classifier import VocabularyDomainClassifier


class HealthcareClassifier(VocabularyDomainClassifier):
    """Domain classifier for the HEALTHCARE domain: it only declares what the domain looks like; scoring is shared (``domain/scoring.py``)."""

    domain = DatasetDomain.HEALTHCARE

    primary_entities = {SemanticType.COST, SemanticType.CUSTOMER, SemanticType.DATE}
    secondary_entities = {SemanticType.EMPLOYEE, SemanticType.IDENTIFIER, SemanticType.REGION}

    # Whole-token words in column names (CamelCase split, plurals accepted). Generic words that appear in every domain
    # ("source", "medium", "segment", "provider", "position") are deliberately left out.
    keywords = {
        "admission", "bed", "blood", "bmi", "chol", "cholesterol", "claim", "clinic", "consultation", "diagnosis", "discharge",
        "doctor", "dosage", "dose", "drug", "ehr", "glucose", "health", "heart", "hospital", "icd", "lab", "medical",
        "medication", "medicine", "nurse", "opd", "patient", "pharmacy", "physician", "prescription", "referral", "referred",
        "sample", "specialty", "surgery", "symptom", "therapy", "treatment", "vitals", "ward"
    }

    # Words other domains use too, or generic nouns: each counts for half a hit (a lone "balance" or "transaction" proves little).
    weak_keywords = {
        "bed", "blood", "claim", "drug", "health", "heart", "lab", "medical", "sample", "treatment"
    }
