"""Regenerate the paper's result tables from eval/results/*.csv, so the numbers in the text cannot drift from the benchmark.

    python -m eval.paper_tables [--results eval/results] [--out eval/results/paper_tables]

Writes one LaTeX fragment per table (booktabs-free `tabular`, include with \\input) plus numbers.json with every figure the paper text quotes. Every
number is computed here from the CSVs; nothing is typed in. Averaging is stated in each caption: "mean of datasets" means the mean of per-dataset rates,
"pooled" means counts summed over datasets first.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Optional

import pandas as pd

from eval.common import RESULTS
from eval.metrics import sensibility as sensibility_metric

UNSAFE = sensibility_metric.UNSAFE


def pct(value: Optional[float], digits: int = 1) -> str:
    return "n/a" if value is None or pd.isna(value) else f"{100 * value:.{digits}f}\\%"


def tabular(columns: list[str], rows: list[list[str]], align: str) -> str:
    lines = [f"\\begin{{tabular}}{{{align}}}", "\\hline", " & ".join(columns) + " \\\\", "\\hline"]
    lines += [" & ".join(str(c) for c in r) + " \\\\" for r in rows]
    lines += ["\\hline", "\\end{tabular}", ""]
    return "\n".join(lines)


def is_adversarial(series: pd.Series) -> pd.Series:
    return series.str.startswith("adversarial")


def class_counts(frame: pd.DataFrame) -> list[list[str]]:
    """Per hand label: columns, refused, not refused. One row per label so the text and the table can be checked against each other."""
    rows = []
    for label in ["non_additive", "identifier", "semi_additive", "additive"]:
        part = frame[frame["label"] == label]
        refused = int(part["refused"].sum())
        rows.append([label.replace("_", "-"), str(len(part)), str(refused), str(len(part) - refused)])
    return rows


def build(results: Path) -> tuple[dict[str, str], dict]:
    read = lambda name: pd.read_csv(results / f"{name}.csv")  # noqa: E731
    tables: dict[str, str] = {}
    numbers: dict = {}

    sem = read("semantic_type")
    sem = sem[sem["system"] == "full"]
    dom = read("domain")
    dom = dom[dom["system"] == "full"]
    kpi = read("kpi")
    numbers["datasets"] = int(len(sem))
    numbers["column_accuracy_mean_of_datasets"] = float(sem["accuracy"].mean())
    numbers["f1_labelled_mean_of_datasets"] = float(sem["f1_labelled"].mean())
    numbers["domain_accuracy_mean_of_datasets"] = float(dom["correct"].astype(float).mean())
    k_full = kpi[kpi["system"] == "full"]
    numbers["hand_kpi_recovery_mean_of_datasets"] = float(k_full["truth_coverage"].mean())

    cls = read("classifier")
    cls = cls[cls["system"] == "full"]
    real, adv = cls[~is_adversarial(cls["dataset"])], cls[is_adversarial(cls["dataset"])]
    tables["table_classifier_25"] = tabular(["hand label", "columns", "refused", "not refused"], class_counts(real), "lrrr")
    tables["table_classifier_pooled_with_adversarial"] = tabular(["hand label", "columns", "refused", "not refused"], class_counts(cls), "lrrr")
    numbers["classifier_25_datasets"] = {r[0]: {"columns": int(r[1]), "refused": int(r[2]), "not_refused": int(r[3])} for r in class_counts(real)}
    numbers["classifier_adversarial_rows"] = int(len(adv))

    non = read("nonsense")
    rows = []
    for system in ["full", "no_sensibility_gate"]:
        for label, part in (("25 datasets", non[(non["system"] == system) & ~is_adversarial(non["dataset"])]), ("adversarial shop table", non[(non["system"] == system) & is_adversarial(non["dataset"])])):
            if part.empty:
                continue
            emitted, bad = int(part["emitted"].sum()), int(part["nonsense"].sum())
            rows.append([system.replace("_", "\\_"), label, str(emitted), str(bad), pct(bad / emitted if emitted else None), pct(part["nonsense_rate"].mean())])
            numbers.setdefault("nonsense", {})[f"{system}/{label}"] = {"emitted": emitted, "nonsense": bad, "pooled_rate": bad / emitted if emitted else None}
    tables["table_nonsense"] = tabular(["system", "data", "KPIs", "nonsense", "pooled rate", "mean of datasets"], rows, "llrrrr")

    for name, path in (("malformed", "malformed.csv"), ("engine_check", "engine_check_items.csv")):
        if not (results / path).exists():
            continue
        frame = read(name if name == "malformed" else "engine_check_items")
        if name == "malformed":
            rows = [[r["system"].replace("_", "\\_"), r["table"].replace("_", "\\_"), str(int(r["emitted"])), str(int(r["valid"])), str(int(r["invalid"])), str(int(r["rejected"]))] for r in frame.sort_values(["table", "system"]).to_dict("records")]
            tables["table_malformed"] = tabular(["system", "table", "emitted", "valid", "invalid", "rejected by gate"], rows, "llrrrr")
            numbers["malformed"] = frame.to_dict("records")
        else:
            rows = []
            for div, part in frame.groupby("divergence", sort=False):
                rows.append([div.replace("_", "\\_"), str(len(part)), str(int(part["engine_differs"].sum())), str(int(part["wrong_written_with_check"].sum())), str(int(part["refused"].sum()))])
            tables["table_engine_check_simulated"] = tabular(["simulated engine sees", "KPIs", "wrong without check", "wrong with check", "refused"], rows, "lrrrr")
    return tables, numbers


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--results", default=str(RESULTS))
    parser.add_argument("--out", default=str(RESULTS / "paper_tables"))
    args = parser.parse_args(argv)
    tables, numbers = build(Path(args.results))
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    for name, text in tables.items():
        (out / f"{name}.tex").write_text(text, encoding="utf-8")
    (out / "numbers.json").write_text(json.dumps(numbers, indent=2, default=float) + "\n", encoding="utf-8")
    print(f"wrote {len(tables)} tables and numbers.json to {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
