from app.common.enums import DatasetDomain
from app.intelligence.decision.plugins import DECISION_ENGINE_REGISTRY


def test_there_is_one_decision_plugin_per_domain_and_each_names_who_should_look() -> None:
    assert {c.target_domain for c in DECISION_ENGINE_REGISTRY} == set(DatasetDomain)
    assert all(c.owner.strip() for c in DECISION_ENGINE_REGISTRY)
    assert len({c.owner for c in DECISION_ENGINE_REGISTRY}) == len(DECISION_ENGINE_REGISTRY)
