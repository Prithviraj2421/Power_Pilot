"""
MARKETING: campaigns, ads, leads, email, social and web traffic.
"""

from app.common.enums import DatasetDomain, SemanticType
from app.intelligence.domain.vocabulary_classifier import VocabularyDomainClassifier


class MarketingClassifier(VocabularyDomainClassifier):
    """Domain classifier for the MARKETING domain: it only declares what the domain looks like; scoring is shared (``domain/scoring.py``)."""

    domain = DatasetDomain.MARKETING

    primary_entities = {SemanticType.COST, SemanticType.CUSTOMER, SemanticType.DATE, SemanticType.REVENUE}
    secondary_entities = {SemanticType.IDENTIFIER, SemanticType.REGION}

    # Whole-token words in column names (CamelCase split, plurals accepted). Generic words that appear in every domain
    # ("source", "medium", "segment", "provider", "position") are deliberately left out.
    keywords = {
        "acquisition", "ad", "adgroup", "audience", "bounce", "cac", "campaign", "click", "conversion", "cpc", "cpm", "ctr",
        "email", "engagement", "funnel", "impression", "keyword", "lead", "likes", "open", "platform", "reach", "roas", "roi",
        "session", "shares", "social", "traffic", "unsubscribe", "utm"
    }

    # Words other domains use too, or generic nouns: each counts for half a hit (a lone "balance" or "transaction" proves little).
    weak_keywords = {
        "audience", "email", "engagement", "lead", "likes", "open", "platform", "reach", "session", "shares", "social", "traffic"
    }
