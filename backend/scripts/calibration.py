"""How well do PowerPilot's confidences match how often it is right?

Given a folder of labelled datasets (the benchmark's `eval/labels/<id>.json`, each with the true semantic type of every column
and the true domain, next to `<id>.csv` in a data folder), run entity detection and domain classification and report:

* accuracy of column types and of the domain,
* Expected Calibration Error (ECE, 10 bins by default) of both, and of the columns PowerPilot flagged ambiguous versus those
  it did not (a useful ambiguity flag should sit on the shaky predictions),
* a reliability diagram (PNG): for each confidence bin, how often the prediction was right. A calibrated system follows the
  diagonal; bars below it are over-confident.

    python -m scripts.calibration
    python -m scripts.calibration --labels eval/labels --data eval/datasets/raw --out eval/results/calibration --bins 10

Writes calibration.json, bins.csv and reliability.png into the output folder.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Sequence

import pandas as pd

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app.models.data_quality_models import PreparationConfig  # noqa: E402
from app.pipeline.intelligence_pipeline import PowerPilotIntelligencePipeline  # noqa: E402
from eval.common import expected_calibration_error  # noqa: E402


@dataclass(frozen=True)
class Bin:
    low: float
    high: float
    count: int
    confidence: float  # mean confidence of the predictions in the bin
    accuracy: float  # share of them that were right


def reliability_bins(confidences: Sequence[float], correct: Sequence[bool], bins: int = 10) -> list[Bin]:
    """Per-bin mean confidence and accuracy (empty bins are omitted). A confidence of exactly 1.0 lands in the last bin."""
    out = []
    for b in range(bins):
        low, high = b / bins, (b + 1) / bins
        members = [i for i, c in enumerate(confidences) if (low <= c < high) or (b == bins - 1 and c == 1.0)]
        if members:
            out.append(
                Bin(low, high, len(members), sum(confidences[i] for i in members) / len(members), sum(correct[i] for i in members) / len(members))
            )
    return out


def predict(df: pd.DataFrame, name: str, pipeline: Optional[PowerPilotIntelligencePipeline] = None):
    """Run only what is being calibrated: cleaning, schema, entity detection and domain classification."""
    pipeline = pipeline or PowerPilotIntelligencePipeline()
    cleaned, _ = pipeline.dqpe.prepare_data(df.copy(), config=PreparationConfig(), dataset_name=name)
    profile = pipeline.schema_analyzer.analyze(cleaned, dataset_name=name)
    pipeline.entity_detector.detect(profile, cleaned)
    pipeline.domain_classifier.classify(profile)
    return profile


def evaluate(labels_dir: Path, data_dir: Path) -> tuple[list[dict], list[dict]]:
    """(column rows, domain rows) over every labelled dataset that has data."""
    pipeline = PowerPilotIntelligencePipeline()
    columns: list[dict] = []
    domains: list[dict] = []
    for label_file in sorted(labels_dir.glob("*.json")):
        label = json.loads(label_file.read_text(encoding="utf-8"))
        data_file = data_dir / f"{label_file.stem}.csv"
        if not data_file.exists():
            print(f"skipping {label_file.stem}: no {data_file}", file=sys.stderr)
            continue
        profile = predict(pd.read_csv(data_file, low_memory=False), f"{label_file.stem}.csv", pipeline)
        found = {c.name: c for c in profile.columns}
        for name, truth in label["columns"].items():
            column = found.get(name)
            columns.append(
                {
                    "dataset": label_file.stem, "column": name, "truth": truth,
                    "predicted": str(column.semantic_type) if column else "missing",
                    "confidence": float(column.confidence) if column else 0.0,
                    "ambiguous": bool(column.ambiguous) if column else False,
                }
            )
        domains.append(
            {
                "dataset": label_file.stem, "truth": label["domain"], "predicted": str(profile.detected_domain),
                "confidence": float(profile.domain_confidence), "ambiguous": bool(profile.domain_ambiguous),
            }
        )
    return columns, domains


def summarise(rows: list[dict], bins: int) -> dict:
    if not rows:
        return {"n": 0}
    confidences = [r["confidence"] for r in rows]
    correct = [r["truth"] == r["predicted"] for r in rows]
    flagged = [r for r in rows if r["ambiguous"]]
    firm = [r for r in rows if not r["ambiguous"]]
    accuracy = lambda items: (sum(r["truth"] == r["predicted"] for r in items) / len(items)) if items else None  # noqa: E731
    return {
        "n": len(rows),
        "accuracy": sum(correct) / len(rows),
        "ece": expected_calibration_error(confidences, correct, bins),
        "mean_confidence": sum(confidences) / len(rows),
        "ambiguous": len(flagged),
        "accuracy_when_ambiguous": accuracy(flagged),
        "accuracy_when_not_ambiguous": accuracy(firm),
    }


def draw(figures: dict[str, list[Bin]], summaries: dict[str, dict], path: Path) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, axes = plt.subplots(1, len(figures), figsize=(5.5 * len(figures), 5.2), squeeze=False)
    for axis, (title, data) in zip(axes[0], figures.items()):
        axis.plot([0, 1], [0, 1], "--", color="grey", label="perfectly calibrated")
        for b in data:
            axis.bar((b.low + b.high) / 2, b.accuracy, width=(b.high - b.low) * 0.9, color="#3b82f6", alpha=0.8, edgecolor="white")
            axis.text((b.low + b.high) / 2, min(b.accuracy + 0.02, 0.98), str(b.count), ha="center", fontsize=8)
        s = summaries[title]
        subtitle = f"n = {s['n']}" + (f", accuracy {s['accuracy']:.0%}, ECE {s['ece']:.3f}" if s["n"] else "")
        axis.set_title(f"{title}\n{subtitle}")
        axis.set_xlabel("confidence")
        axis.set_ylabel("accuracy in bin (numbers: predictions in bin)")
        axis.set_xlim(0, 1)
        axis.set_ylim(0, 1.05)
        axis.legend(loc="upper left")
    fig.tight_layout()
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(path, dpi=130)
    plt.close(fig)


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--labels", type=Path, default=BACKEND / "eval" / "labels")
    parser.add_argument("--data", type=Path, default=BACKEND / "eval" / "datasets" / "raw")
    parser.add_argument("--out", type=Path, default=BACKEND / "eval" / "results" / "calibration")
    parser.add_argument("--bins", type=int, default=10)
    args = parser.parse_args(argv)

    logging.disable(logging.INFO)
    columns, domains = evaluate(args.labels, args.data)
    if not columns:
        print(f"No labelled datasets with data found in {args.labels} / {args.data}", file=sys.stderr)
        return 1
    summaries = {"Column semantic types": summarise(columns, args.bins), "Dataset domain": summarise(domains, args.bins)}
    figures = {
        "Column semantic types": reliability_bins([r["confidence"] for r in columns], [r["truth"] == r["predicted"] for r in columns], args.bins),
        "Dataset domain": reliability_bins([r["confidence"] for r in domains], [r["truth"] == r["predicted"] for r in domains], args.bins),
    }
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "calibration.json").write_text(json.dumps(summaries, indent=2), encoding="utf-8")
    pd.DataFrame(
        [{"what": title, **b.__dict__} for title, data in figures.items() for b in data]
    ).to_csv(args.out / "bins.csv", index=False)
    draw(figures, summaries, args.out / "reliability.png")

    for title, s in summaries.items():
        print(f"{title}: n={s['n']} accuracy={s.get('accuracy', 0):.1%} ECE({args.bins} bins)={s.get('ece') or 0:.3f} "
              f"ambiguous={s.get('ambiguous')} (accuracy {s.get('accuracy_when_ambiguous')} vs {s.get('accuracy_when_not_ambiguous')} otherwise)")
    print(f"wrote {args.out / 'reliability.png'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
