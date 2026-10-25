from app.common.enums import DatasetDomain
from app.intelligence.decision_engine import DecisionEngine
from app.models.dataset_profile import DatasetProfile
from app.models.decision_models import DecisionReport


def test_decision_engine_routes_by_domain_and_says_so_when_it_has_nothing_to_go_on() -> None:
    profile = DatasetProfile(dataset_name="pos_transactions", total_rows=500, total_columns=6, detected_domain=DatasetDomain.RETAIL)

    report = DecisionEngine().decide(profile)  # no data: nothing to compute a decision from

    assert isinstance(report, DecisionReport)
    assert report.domain == DatasetDomain.RETAIL
    assert report.primary_decisions == () and report.scenario_options == ()
    assert "does not invent" in report.executive_decision_summary
