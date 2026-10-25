import pytest

from app.common.enums import DatasetDomain
from app.intelligence.decision.plugins import DECISION_ENGINE_REGISTRY
from app.models.dataset_profile import DatasetProfile
from app.models.decision_models import DecisionReport


@pytest.mark.parametrize("plugin_cls", DECISION_ENGINE_REGISTRY, ids=lambda c: c.__name__)
def test_every_domain_plugin_reports_its_domain_and_never_invents_a_recommendation(plugin_cls) -> None:
    profile = DatasetProfile(dataset_name="x", total_rows=100, total_columns=5, detected_domain=plugin_cls.target_domain)

    report = plugin_cls().decide(profile)

    assert isinstance(report, DecisionReport) and report.domain == plugin_cls.target_domain
    assert report.primary_decisions == ()  # no data frame, so nothing to compute from
