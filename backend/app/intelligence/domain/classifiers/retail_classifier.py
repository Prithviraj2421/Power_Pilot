"""
RETAIL: shops, POS bills, sales registers, e-commerce orders.
"""

from app.common.enums import DatasetDomain, SemanticType
from app.intelligence.domain.vocabulary_classifier import VocabularyDomainClassifier


class RetailClassifier(VocabularyDomainClassifier):
    """Domain classifier for the RETAIL domain: it only declares what the domain looks like; scoring is shared (``domain/scoring.py``)."""

    domain = DatasetDomain.RETAIL

    primary_entities = {SemanticType.CUSTOMER, SemanticType.PRODUCT, SemanticType.REVENUE, SemanticType.QUANTITY}
    secondary_entities = {SemanticType.PROFIT, SemanticType.COST, SemanticType.REGION, SemanticType.DATE}

    # Whole-token words in column names (CamelCase split, plurals accepted). Generic words that appear in every domain
    # ("source", "medium", "segment", "provider", "position") are deliberately left out.
    keywords = {
        "barcode", "basket", "bill", "billing", "brand", "cart", "cashier", "category", "checkout", "customer", "discount",
        "footfall", "gst", "hsn", "item", "merchandise", "mrp", "order", "outlet", "pos", "product", "retail", "return",
        "returned", "sale", "sales", "shop", "sku", "stock", "store", "transaction"
    }

    # Words other domains use too, or generic nouns: each counts for half a hit (a lone "balance" or "transaction" proves little).
    weak_keywords = {
        "brand", "category", "discount", "item", "order", "return", "returned", "stock", "transaction"
    }
