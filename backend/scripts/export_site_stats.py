"""Writes frontend/src/data/siteStats.json: the numbers and stage names the landing page shows, read from the benchmark and the pipeline.

Nothing on the landing page is typed in by hand. The stats are parsed from eval/results/summary.md (itself written by the eval harness), the
stage names from the "# Stage N:" comments in app/pipeline/intelligence_pipeline.py. tests/eval/test_site_stats.py regenerates this file and
compares it with the committed one, so it cannot be edited by hand or go stale after a new benchmark run.

    python -m scripts.export_site_stats          # from backend/
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

BACKEND = Path(__file__).resolve().parents[1]
SUMMARY = BACKEND / "eval" / "results" / "summary.md"
PIPELINE = BACKEND / "app" / "pipeline" / "intelligence_pipeline.py"
OUT = BACKEND.parent / "frontend" / "src" / "data" / "siteStats.json"

# Said in words, with no numbers in them: facts about how the benchmark was made, which the tables do not carry.
CAVEATS = (
    "Labels come from one annotator.",
    "The probe sets were written by the same author as the code.",
    "Hindi and Marathi wording has not been reviewed by a native speaker.",
    "No model-backed baseline has been run yet.",
)

Table = list[dict[str, str]]


def _sections(text: str) -> dict[str, Table]:
    """{section title: rows as {column header: cell}} for every markdown table in the summary."""
    sections: dict[str, Table] = {}
    title = ""
    header: list[str] = []
    for line in text.splitlines():
        if line.startswith("## "):
            title = line[3:].strip()
            sections[title] = []
            header = []
        elif line.startswith("|") and title:
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if not header:
                header = cells
            elif not set("".join(cells)) <= set("-: "):
                sections[title].append(dict(zip(header, cells)))
    return sections


def _row(table: Table, **match: str) -> dict[str, str]:
    for row in table:
        if all(row.get(k) == v for k, v in match.items()):
            return row
    raise KeyError(f"no row matching {match} in {[list(r.values())[:2] for r in table]}")


def _number(cell: str) -> float:
    return float(cell.replace(",", "").rstrip("%"))


def _int(cell: str) -> int:
    return int(_number(cell))


def _stage_names() -> list[dict[str, Any]]:
    """The pipeline's own stages, in order, from its comments, then the assembly the docstring calls the 12th."""
    stages = []
    for number, rest in re.findall(r"#\s*Stage\s+(\d+):\s*(.+)", PIPELINE.read_text(encoding="utf-8")):
        label = re.split(r"\s*[(.]", rest.strip())[0].strip()
        stages.append({"id": int(number), "label": label})
    stages.append({"id": len(stages) + 1, "label": "Assemble the result"})
    return stages


def build() -> dict[str, Any]:
    text = SUMMARY.read_text(encoding="utf-8")
    sec = _sections(text)
    datasets = _int(re.search(r"(\d+) datasets", text).group(1))  # type: ignore[union-attr]

    semantic = _row(sec["Semantic types and domain"], system="full")
    kpi = _row(sec["KPIs"], system="full")
    nonsense = _row(sec["Nonsense measures"], system="full", data=f"{datasets} datasets")
    naive = _row(sec["Nonsense measures"], system="no_sensibility_gate", data=f"{datasets} datasets")
    additivity = _row(sec["Additivity classifier (both sides)"], data=f"{datasets} datasets")
    faithful = _row(sec["Explanation faithfulness"], system="full")
    reverse = _row(sec["Reverse-engineering legacy reports"], system="full")
    copilot = _row(sec["Copilot grounding"], system="powerpilot_rules")

    public = f"{datasets} public datasets"
    stats = [
        {
            "id": "kpi-validity",
            "value": _number(kpi["validity (refs exist and executes)"]),
            "unit": "percent",
            "label": "of KPI formulas run and match an independent evaluator",
            "scope": f"{public}, {_int(nonsense['KPIs emitted'])} KPIs shown. The evaluator is ours.",
        },
        {
            "id": "nonsense-measures",
            "value": _number(nonsense["rate (pooled)"]),
            "unit": "percent",
            "label": "of measures are nonsense with the gate, against the rate without it",
            "scope": f"{public}, hand-labelled columns. Without the gate: {naive['rate (pooled)']}.",
            "compare": _number(naive["rate (pooled)"]),
        },
        {
            "id": "explanation-numbers",
            "value": _number(faithful["cards with every number accounted for"]),
            "unit": "percent",
            "label": "of explanation cards trace every number to a recorded fact",
            "scope": f"{_int(faithful['numbers checked']):,} numbers in {_int(faithful['cards (KPI x language)']):,} cards (English, Hindi, Marathi).",
        },
        {
            "id": "planted-mistakes",
            "value": _number(reverse["planted-mistake recall"]),
            "unit": "percent",
            "label": "of planted mistakes in legacy reports are found",
            "scope": f"{_int(reverse['reports'])} synthetic reports with planted errors. Precision {reverse['planted-mistake precision']}.",
        },
    ]

    limits = [
        {
            "id": "domain-accuracy",
            "value": _number(semantic["domain accuracy"]),
            "unit": "percent",
            "label": "domain accuracy",
            "scope": f"{public}. When unsure it says unknown instead of guessing.",
        },
        {
            "id": "unsafe-recall",
            "value": _number(additivity["recall"]),
            "unit": "percent",
            "label": "of columns that must not be summed are caught",
            "scope": f"{_int(additivity['columns that must not be summed'])} hand-labelled columns, tuned on this set.",
        },
        {
            "id": "recovered-kpis",
            "value": _number(kpi["hand-computed KPIs recovered"]),
            "unit": "percent",
            "label": "of hand-computed KPIs are recovered",
            "scope": f"{public}, compared with hand-written pandas.",
        },
        {
            "id": "copilot-correct",
            "value": _number(copilot["answers that are correct"]),
            "unit": "percent",
            "label": "of rules-copilot answers are correct",
            "scope": f"{copilot['questions answered']} questions. It never states an unsupported number.",
        },
    ]

    return {
        "source": "backend/eval/results/summary.md",
        "datasets": datasets,
        "redShare": round(_number(naive["rate (pooled)"]) / 100, 4),
        "stats": stats,
        "limits": limits,
        "caveats": list(CAVEATS),
        "stages": _stage_names(),
    }


def render() -> str:
    return json.dumps(build(), indent=2, ensure_ascii=False) + "\n"


def main() -> int:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(render(), encoding="utf-8", newline="\n")
    print(f"wrote {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
