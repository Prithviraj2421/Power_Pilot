"""The what-if text must read right for any domain: a hospital's race values do not "sell"."""
from app.intelligence.decision.evidence import Concentration
from app.intelligence.decision.evidence_plugin import EvidenceDecisionPlugin


def concentration(top_count: int) -> Concentration:
    return Concentration(
        kpi_name="Total Time In Hospital", column="time_in_hospital", dimension="race", groups=5, top_count=top_count,
        share=0.767, total=88087.0, top_names=("Caucasian",), top_shares=(0.767,),
    )


def test_the_first_what_if_does_not_say_sell_and_agrees_in_number() -> None:
    plugin = EvidenceDecisionPlugin.__new__(EvidenceDecisionPlugin)

    one = plugin._what_ifs(concentration(1))[0].scenario_name
    three = plugin._what_ifs(concentration(3))[0].scenario_name

    assert "sell" not in one and "sell" not in three
    assert one == "Your top 1 race value falls by 10%"
    assert three == "Your top 3 race values each fall by 10%"
