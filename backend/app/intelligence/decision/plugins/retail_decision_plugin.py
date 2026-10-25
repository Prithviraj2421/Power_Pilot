from app.common.enums import DatasetDomain
from app.intelligence.decision.evidence_plugin import EvidenceDecisionPlugin


class RetailDecisionPlugin(EvidenceDecisionPlugin):
    """RETAIL: decisions come from the shared evidence rules; this plugin only says who should look at them."""

    target_domain = DatasetDomain.RETAIL
    owner = "Shop owner / merchandising"
