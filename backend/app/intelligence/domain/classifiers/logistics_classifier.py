"""
LOGISTICS: shipments, couriers, fleets, warehouses, procurement.
"""

from app.common.enums import DatasetDomain, SemanticType
from app.intelligence.domain.vocabulary_classifier import VocabularyDomainClassifier


class LogisticsClassifier(VocabularyDomainClassifier):
    """Domain classifier for the LOGISTICS domain: it only declares what the domain looks like; scoring is shared (``domain/scoring.py``)."""

    domain = DatasetDomain.LOGISTICS

    primary_entities = {SemanticType.DATE, SemanticType.PRODUCT, SemanticType.QUANTITY, SemanticType.REGION}
    secondary_entities = {SemanticType.COST, SemanticType.IDENTIFIER}

    # Whole-token words in column names (CamelCase split, plurals accepted). Generic words that appear in every domain
    # ("source", "medium", "segment", "provider", "position") are deliberately left out.
    keywords = {
        "awb", "bin", "cargo", "carrier", "consignment", "courier", "delivered", "delivery", "destination", "dispatch", "driver",
        "eta", "fleet", "freight", "fuel", "hub", "inbound", "inventory", "load", "logistics", "origin", "outbound", "pallet",
        "procurement", "rider", "route", "shipment", "shipping", "supplier", "toll", "tracking", "transit", "transport", "trip",
        "vehicle", "warehouse"
    }

    # Words other domains use too, or generic nouns: each counts for half a hit (a lone "balance" or "transaction" proves little).
    weak_keywords = {
        "bin", "destination", "hub", "inventory", "load", "origin", "procurement", "route", "supplier", "transport", "trip"
    }
