"""The column a "how many patients / orders / customers" KPI counts is the entity, not a lookup code that happens to share a word.

Found with the hospital sample: `Total Patient Admissions` was DISTINCTCOUNT(admission_type_id), which is 8 (the number of admission-type codes), because
`patient_nbr` was not recognised as an identifier ("nbr") and the next keyword, "admission", matched the code column. 17,988 patients were reported as 8.
"""
from dataclasses import replace

from app.common.enums import DatasetDomain, PhysicalType
from app.intelligence.kpi.column_resolver import ColumnResolver
from app.intelligence.kpi.ir import Measure, Op
from app.intelligence.kpi.plugins.healthcare_kpi_plugin import HealthcareKPIPlugin

I = PhysicalType.INTEGER


def hospital_profile(make_profile, rows: int = 20000):
    profile = make_profile(
        "hospital.csv", DatasetDomain.HEALTHCARE,
        ("encounter_id", I, True), ("patient_nbr", I), ("admission_type_id", I), ("discharge_disposition_id", I), ("time_in_hospital", I),
    )
    distinct = {"encounter_id": rows, "patient_nbr": int(rows * 0.9), "admission_type_id": 8, "discharge_disposition_id": 25, "time_in_hospital": 14}
    columns = [replace(c, unique_count=distinct[c.name]) for c in profile.columns]
    return replace(profile, total_rows=rows, columns=columns)


def test_patients_are_counted_on_the_patient_column_not_an_admission_type_code(make_profile) -> None:
    kpis = {k.name: k for k in HealthcareKPIPlugin().recommend(hospital_profile(make_profile))}

    assert kpis["Total Patient Admissions"].expression == Measure(Op.DISTINCT_COUNT, "patient_nbr")


def test_nbr_is_an_identifier_word(make_profile) -> None:
    resolver = ColumnResolver(hospital_profile(make_profile))

    assert resolver.identifier(None, ("patient",)) == "patient_nbr"


def test_a_lookup_code_is_still_used_when_nothing_better_exists(make_profile) -> None:
    # a small file whose only "admission" column is a code: counting it is better than inventing a column, and the old behaviour for small data is kept
    profile = make_profile("tiny.csv", DatasetDomain.HEALTHCARE, ("admission_id", I))
    profile = replace(profile, total_rows=100, columns=[replace(profile.columns[0], unique_count=8)])

    assert ColumnResolver(profile).identifier(None, ("admission",)) == "admission_id"
