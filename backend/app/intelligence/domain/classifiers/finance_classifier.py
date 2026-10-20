"""
FINANCE: bank statements, ledgers, loans, budgets, investments.
"""

from app.common.enums import DatasetDomain, SemanticType
from app.intelligence.domain.vocabulary_classifier import VocabularyDomainClassifier


class FinanceClassifier(VocabularyDomainClassifier):
    """Domain classifier for the FINANCE domain: it only declares what the domain looks like; scoring is shared (``domain/scoring.py``)."""

    domain = DatasetDomain.FINANCE

    primary_entities = {SemanticType.COST, SemanticType.DATE, SemanticType.IDENTIFIER, SemanticType.PROFIT, SemanticType.REVENUE}
    secondary_entities = {SemanticType.CUSTOMER, SemanticType.REGION}

    # Whole-token words in column names (CamelCase split, plurals accepted). Generic words that appear in every domain
    # ("source", "medium", "segment", "provider", "position") are deliberately left out.
    keywords = {
        "account", "asset", "balance", "bank", "borrower", "branch", "budget", "card", "cash", "cheque", "credit", "currency",
        "debit", "dividend", "emi", "equity", "expense", "financial", "folio", "fund", "interest", "investment", "invoice",
        "ledger", "liability", "loan", "merchant", "mutual", "narration", "nav", "outstanding", "overdue", "payment", "portfolio",
        "premium", "principal", "sanction", "tax", "transaction", "txn", "variance", "voucher"
    }

    # Words other domains use too, or generic nouns: each counts for half a hit (a lone "balance" or "transaction" proves little).
    weak_keywords = {
        "account", "balance", "budget", "card", "cash", "currency", "expense", "fund", "interest", "invoice", "payment", "tax",
        "transaction", "variance"
    }
