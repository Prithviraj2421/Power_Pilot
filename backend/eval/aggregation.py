"""Hand-labelled aggregation class of every numeric column in the benchmark: may it be added up?

    python -m eval.aggregation      # check every numeric column is labelled, and rewrite eval/aggregation_labels.json

Classes: ``additive`` (adding rows is meaningful: sales, counts, durations), ``non_additive`` (a per-record measurement, rate, score
or category code: adding rows means nothing), ``semi_additive`` (a level over time), ``identifier`` (a label), and ``ambiguous``
(both readings are defensible, e.g. a length of stay, whose sum is patient-days). Ambiguous columns are never scored. Columns
holding only 0/1 are flags (the sum is a count, but a coded 0/1 such as sex is not): all ``ambiguous`` too.

SINGLE ANNOTATOR. These labels are one person's judgement, written independently of the classifier and before looking at what it
said, and families of generated columns (W0..W51, X1..X23) are labelled by pattern. They make the nonsense-measure rate
indicative, not independent ground truth.
"""

from __future__ import annotations

import json
import re
from typing import Optional

import pandas as pd

from eval.common import EVAL, RAW

PATH = EVAL / "aggregation_labels.json"
CLASSES = ("additive", "non_additive", "semi_additive", "identifier", "ambiguous")
UNSAFE = ("non_additive", "identifier")  # SUM over these is a nonsense measure


def _spec(additive=(), non_additive=(), identifier=(), semi_additive=(), ambiguous=()):
    return {"additive": list(additive), "non_additive": list(non_additive), "identifier": list(identifier),
            "semi_additive": list(semi_additive), "ambiguous": list(ambiguous)}


SPEC = {
    "golden_superstore": _spec(["Sales", "Quantity", "Profit"], ["Discount"], ["Row ID", "Postal Code"]),
    "synthetic_finance": _spec(["revenue", "expense", "profit", "budget_amount", "budget_variance"], identifier=["account_id"]),
    "synthetic_healthcare": _spec(["treatment_cost"], ["age", "satisfaction_score"], ambiguous=["length_of_stay_days", "readmission_flag"]),
    "synthetic_hr": _spec(["salary", "bonus"], ["tenure_years", "performance_rating"], ambiguous=["attrition_flag"]),
    "synthetic_retail": _spec(["quantity", "sales_amount", "profit"], ["unit_price", "discount"], ["order_id", "customer_id"]),
    "uci_absenteeism": _spec(
        ["Absenteeism time in hours"],
        ["Reason for absence", "Month of absence", "Day of the week", "Seasons", "Distance from Residence to Work", "Service time", "Age",
         "Work load Average/day ", "Hit target", "Education", "Weight", "Height", "Body mass index"],
        ["ID"], ambiguous=["Transportation expense", "Son", "Pet", "Disciplinary failure", "Social drinker", "Social smoker"]),
    "uci_bank_marketing": _spec(["duration", "campaign", "previous"], ["age", "day_of_week", "pdays"], ambiguous=["balance"]),
    "uci_bike_sharing": _spec(["casual", "registered", "cnt"], ["season", "yr", "mnth", "hr", "holiday", "weekday", "workingday", "weathersit", "temp", "atemp", "hum", "windspeed"], ["instant"]),
    "uci_breast_cancer": _spec(identifier=["ID"]),  # every measurement column is non-additive: see PATTERNS
    "uci_credit_default": _spec(identifier=["ID"], ambiguous=["X1", "Y"]),  # see PATTERNS for X2..X23
    "uci_diabetes_hospitals": _spec(
        ["num_lab_procedures", "num_procedures", "num_medications", "number_outpatient", "number_emergency", "number_inpatient", "number_diagnoses"],
        identifier=["encounter_id", "patient_nbr", "admission_type_id", "discharge_disposition_id", "admission_source_id"], ambiguous=["time_in_hospital"]),
    "uci_garment_employees": _spec(
        ["over_time", "incentive", "idle_time", "no_of_style_change"], ["targeted_productivity", "smv", "actual_productivity"], ["team"],
        semi_additive=["no_of_workers"], ambiguous=["wip", "idle_men"]),
    "uci_german_credit": _spec(["Attribute5"], ["Attribute8", "Attribute11", "Attribute13", "class"], ambiguous=["Attribute2", "Attribute16", "Attribute18"]),
    "uci_hcv": _spec(non_additive=["Age", "ALB", "ALP", "ALT", "AST", "BIL", "CHE", "CHOL", "CREA", "CGT", "PROT"], identifier=["ID"]),
    "uci_heart_disease": _spec(non_additive=["age", "sex", "cp", "trestbps", "chol", "fbs", "restecg", "thalach", "exang", "oldpeak", "slope", "ca", "thal", "num"]),
    "uci_heart_failure": _spec(non_additive=["age", "creatinine_phosphokinase", "ejection_fraction", "platelets", "serum_creatinine", "serum_sodium", "sex"],
                               ambiguous=["anaemia", "diabetes", "high_blood_pressure", "smoking", "death_event", "time"]),
    "uci_metro_traffic": _spec(["traffic_volume"], ["temp", "clouds_all"], ambiguous=["rain_1h", "snow_1h"]),
    "uci_online_retail": _spec(["Quantity"], ["UnitPrice"], ["CustomerID"]),
    "uci_online_shoppers": _spec(
        ["Administrative", "Administrative_Duration", "Informational", "Informational_Duration", "ProductRelated", "ProductRelated_Duration"],
        ["BounceRates", "ExitRates", "PageValues", "SpecialDay"], ["OperatingSystems", "Browser", "Region", "TrafficType"]),
    "uci_power_tetouan": _spec(["Zone 1 Power Consumption", "Zone 2  Power Consumption", "Zone 3  Power Consumption"],
                               ["Temperature", "Humidity", "Wind Speed", "general diffuse flows", "diffuse flows"]),
    "uci_predictive_maintenance": _spec(non_additive=["Air temperature", "Process temperature", "Rotational speed", "Torque"], identifier=["UID"],
                                        ambiguous=["Tool wear", "Machine failure", "TWF", "HDF", "PWF", "OSF", "RNF"]),
    "uci_real_estate": _spec(non_additive=["X1 transaction date", "X2 house age", "X3 distance to the nearest MRT station", "X5 latitude", "X6 longitude", "Y house price of unit area"],
                             identifier=["No"], ambiguous=["X4 number of convenience stores"]),
    "uci_sales_weekly": _spec(non_additive=["MIN", "MAX"]),  # W0..W51 additive, Normalized * non-additive: see PATTERNS
    "uci_seoul_bike": _spec(["Rented Bike Count"], ["Hour", "Temperature", "Humidity", "Wind speed", "Visibility", "Dew point temperature", "Solar Radiation"], ambiguous=["Rainfall", "Snowfall"]),
    "uci_wholesale": _spec(["Fresh", "Milk", "Grocery", "Frozen", "Detergents_Paper", "Delicassen"], identifier=["Channel", "Region"]),
}

PATTERNS: dict[str, list[tuple[str, str]]] = {
    "uci_breast_cancer": [(r"^(radius|texture|perimeter|area|smoothness|compactness|concavity|concave_points|symmetry|fractal_dimension)\d$", "non_additive")],
    "uci_credit_default": [(r"^X(2|3|4|5|6|7|8|9|10|11)$", "non_additive"), (r"^X(1[2-9]|2[0-3])$", "additive")],
    "uci_sales_weekly": [(r"^W\d+$", "additive"), (r"^Normalized \d+$", "non_additive")],
}


def classify(ident: str, column: str, frame: Optional[pd.DataFrame] = None) -> Optional[str]:
    """The label of one column, or None if it is not labelled."""
    for kind, names in SPEC.get(ident, {}).items():
        if column in names:
            return kind
    for pattern, kind in PATTERNS.get(ident, []):
        if re.match(pattern, column):
            return kind
    if frame is not None and column in frame.columns:
        values = pd.to_numeric(frame[column], errors="coerce").dropna()
        if len(values) and set(values.unique()) <= {0, 1}:
            return "ambiguous"
    return None


def numeric_columns(frame: pd.DataFrame) -> list[str]:
    return [c for c in frame.columns if pd.api.types.is_numeric_dtype(frame[c]) and not pd.api.types.is_bool_dtype(frame[c])]


def build() -> dict[str, dict[str, str]]:
    labels: dict[str, dict[str, str]] = {}
    for ident in sorted(SPEC):
        frame = pd.read_csv(RAW / f"{ident}.csv", low_memory=False)
        labels[ident] = {}
        for column in numeric_columns(frame):
            kind = classify(ident, column, frame)
            if kind is None:
                raise SystemExit(f"{ident}: numeric column {column!r} is not labelled")
            labels[ident][column] = kind
    return labels


def load() -> dict[str, dict[str, str]]:
    return json.loads(PATH.read_text(encoding="utf-8"))


def main() -> None:
    labels = build()
    PATH.write_text(json.dumps(labels, indent=1, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")
    counts: dict[str, int] = {}
    for columns in labels.values():
        for kind in columns.values():
            counts[kind] = counts.get(kind, 0) + 1
    print(f"{len(labels)} datasets, {sum(counts.values())} numeric columns:", counts)


if __name__ == "__main__":
    main()
