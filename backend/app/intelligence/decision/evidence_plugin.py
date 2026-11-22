"""Decisions that rest only on facts computed from the data. The domain plugins only say who should look at them.

What is no longer here, on purpose: a return on investment, a probability of success, a projected revenue, a confidence score or a "15%"
that nothing computed. PowerPilot does not forecast, so it does not state what an action will earn. A decision is one of:

* a KPI that moved by at least ``decision_min_change_pct`` between the latest complete month and the one before;
* a concentration: the top 20% of a dimension bringing at least ``decision_min_concentration`` of a total;
* a trend that already survived the false-discovery correction (an insight), restated with its own statistics. A correlation is not a decision:
  it says what moves together, not what to do.

Urgency and risk are rules on the size of the number, written in each decision's reasoning. With nothing to act on the report says so.
"""

from __future__ import annotations

from typing import Optional

import pandas as pd

from app.common.enums import DatasetDomain
from app.core.config import get_settings
from app.intelligence.decision.base_decision_plugin import BaseDecisionPlugin
from app.intelligence.decision.evidence import Concentration, Movement, concentration, kpi_movements
from app.intelligence.kpi.column_resolver import ColumnResolver
from app.models.business_profile import BusinessProfile
from app.models.dashboard_models import DashboardRecommendationReport
from app.models.data_intelligence_models import DataIntelligenceReport
from app.models.dataset_profile import DatasetProfile
from app.models.decision_models import DecisionAction, DecisionReport, ScenarioOption
from app.models.insight_models import InsightReport
from app.models.kpi_report import KPIReport
from app.models.relationship_models import RelationshipReport

MAX_MOVEMENTS = 3
MAX_INSIGHTS = 2
BIG_CHANGE_PCT = 25.0
WHAT_IF_DROP = 0.10
_SEVERITY_URGENCY = {"CRITICAL": "IMMEDIATE", "HIGH": "SHORT_TERM"}
_NO_DECISIONS = (
    "Nothing in this data moved enough, or was concentrated enough, to call for a decision. "
    "PowerPilot does not invent recommendations or forecast returns."
)


def _fmt(value: float) -> str:
    return f"{value:,.0f}" if abs(value) >= 1000 else f"{value:,.2f}"


class EvidenceDecisionPlugin(BaseDecisionPlugin):
    """Shared by every domain: ``owner`` (who should look) is the only domain-specific word."""

    owner: str = "Business owner"

    def decide(
        self,
        dataset_profile: DatasetProfile,
        business_profile: Optional[BusinessProfile] = None,
        intelligence_report: Optional[DataIntelligenceReport] = None,
        insight_report: Optional[InsightReport] = None,
        relationship_report: Optional[RelationshipReport] = None,
        kpi_report: Optional[KPIReport] = None,
        dashboard_report: Optional[DashboardRecommendationReport] = None,
        df: Optional[pd.DataFrame] = None,
    ) -> DecisionReport:
        settings = get_settings()
        date_column = ColumnResolver(dataset_profile).date()
        actions: list[DecisionAction] = []

        movers = [m for m in kpi_movements(kpi_report, df, date_column) if abs(m.change_pct) >= settings.decision_min_change_pct]
        actions += [self._movement(m) for m in movers[:MAX_MOVEMENTS]]

        spread = concentration(kpi_report, df, dataset_profile)
        scenarios: list[ScenarioOption] = []
        if spread is not None and spread.share >= settings.decision_min_concentration:
            actions.append(self._concentration(spread))
            scenarios = self._what_ifs(spread)

        actions += self._from_insights(insight_report)

        return DecisionReport(
            executive_decision_summary=self._summary(actions),
            domain=getattr(dataset_profile, "detected_domain", DatasetDomain.UNKNOWN),
            primary_decisions=tuple(actions),
            scenario_options=tuple(scenarios),
            risk_matrix_summary=self._risk_summary(actions),
            all_decisions=tuple(actions),
        )

    # -- decisions ------------------------------------------------------------------------------------------------

    def _movement(self, m: Movement) -> DecisionAction:
        size = abs(m.change_pct)
        fell = m.change_pct < 0
        big = size >= BIG_CHANGE_PCT
        verb, noun = ("fell", "fall") if fell else ("rose", "rise")
        return DecisionAction(
            action_title=f"{m.kpi_name} {verb} {size:.1f}%: find out why",
            description=(
                f"{m.kpi_name} was {_fmt(m.current)} in the latest period against {_fmt(m.previous)} before it ({m.change_pct:+.1f}%). "
                f"Check which products, customers or days account for the {noun}."
            ),
            target_entity=self.owner,
            urgency="IMMEDIATE" if (fell and big) else ("SHORT_TERM" if fell or big else "MEDIUM_TERM"),
            expected_roi="",
            risk_level="HIGH" if big else "MEDIUM",
            confidence=None,
            reasoning=(
                f"Computed on your data: the latest complete month against the month before. Rule: a change of {BIG_CHANGE_PCT:.0f}% or more is "
                f"HIGH, smaller is MEDIUM; a fall is acted on sooner than a rise."
            ),
            supporting_evidence=(m.text,),
        )

    def _concentration(self, c: Concentration) -> DecisionAction:
        pct = c.share * 100
        strongest = ", ".join(f"{name} ({share * 100:.1f}%)" for name, share in zip(c.top_names, c.top_shares))
        risk = "HIGH" if c.share >= 0.8 else "MEDIUM" if c.share >= 0.6 else "LOW"
        return DecisionAction(
            action_title=f"Protect your top {c.top_count} of {c.groups} {c.dimension} values: they bring {pct:.0f}% of {c.kpi_name}",
            description=(
                f"The top {c.top_count} of your {c.groups} {c.dimension} values (the top 20%) bring {pct:.1f}% of the total {c.kpi_name} ({_fmt(c.total)}). "
                f"Losing one of them would hurt far more than losing an average one; look at stock, service and pricing for them first."
            ),
            target_entity=self.owner,
            urgency="SHORT_TERM" if c.share >= 0.8 else "MEDIUM_TERM",
            expected_roi="",
            risk_level=risk,
            confidence=None,
            reasoning=f"Computed by adding {c.column} up for each {c.dimension} value and ranking them. Rule: 80% or more is HIGH, 60% or more MEDIUM, else LOW.",
            supporting_evidence=(f"Biggest: {strongest}", f"{c.groups} different {c.dimension} values in the data"),
        )

    def _what_ifs(self, c: Concentration) -> list[ScenarioOption]:
        drop = WHAT_IF_DROP * 100
        top_loss = WHAT_IF_DROP * c.share * 100
        biggest = c.top_names[0]
        biggest_share = c.top_shares[0] * 100
        note = "An arithmetic what-if on your own numbers, not a forecast"
        top = f"Your top 1 {c.dimension} value falls" if c.top_count == 1 else f"Your top {c.top_count} {c.dimension} values each fall"
        return [
            ScenarioOption(
                scenario_name=f"{top} by {drop:.0f}%",
                description=f"What happens to the total {c.kpi_name} if the top 20% of {c.dimension} values each fall by {drop:.0f}%.",
                assumptions=(note, "Everything else stays the same"),
                projected_impact=f"{c.kpi_name} falls {top_loss:.1f}% ({_fmt(c.total * top_loss / 100)})",
                probability_of_success=None,
            ),
            ScenarioOption(
                scenario_name=f"You lose {biggest} altogether",
                description=f"What happens to the total {c.kpi_name} if the biggest {c.dimension} value, {biggest}, disappeared.",
                assumptions=(note, "Nothing replaces it"),
                projected_impact=f"{c.kpi_name} falls {biggest_share:.1f}% ({_fmt(c.total * biggest_share / 100)})",
                probability_of_success=None,
            ),
        ]

    def _from_insights(self, insight_report: Optional[InsightReport]) -> list[DecisionAction]:
        if insight_report is None:
            return []
        rank = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}
        pool = [i for i in getattr(insight_report, "insights", ()) if i.category == "TREND"]  # a correlation says what moves together, not what to do
        pool.sort(key=lambda i: rank.get(i.severity, 3))
        return [
            DecisionAction(
                action_title=f"Look into: {i.title}",
                description=i.description,
                target_entity=self.owner,
                urgency=_SEVERITY_URGENCY.get(i.severity, "MEDIUM_TERM"),
                expected_roi="",
                risk_level=i.severity if i.severity in ("CRITICAL", "HIGH", "MEDIUM", "LOW") else "MEDIUM",
                confidence=None,
                reasoning="A finding that survived the correction for the number of tests run on this dataset (false discovery rate 5%); its own statistics are quoted.",
                supporting_evidence=tuple(i.supporting_evidence) or (i.description,),
            )
            for i in pool[:MAX_INSIGHTS]
        ]

    # -- the words around them -----------------------------------------------------------------------------------

    @staticmethod
    def _summary(actions: list[DecisionAction]) -> str:
        if not actions:
            return _NO_DECISIONS
        return f"{len(actions)} action(s), each worked out from your own data: " + "; ".join(a.action_title for a in actions[:3]) + "."

    @staticmethod
    def _risk_summary(actions: list[DecisionAction]) -> str:
        if not actions:
            return ""
        counts = {level: sum(a.risk_level == level for a in actions) for level in ("CRITICAL", "HIGH", "MEDIUM", "LOW")}
        return "Risk by the size of each number: " + ", ".join(f"{n} {level.lower()}" for level, n in counts.items() if n) + "."
