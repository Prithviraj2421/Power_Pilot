"""Adversarial tables of malformed columns, and the KPI validity of what the pipeline emits from them.

The public datasets rarely contain the inputs that the KPI verification gate (`verify()`) exists for, so the ablation `no_kpi_verifier` changes nothing on
them. Each table here carries ONE defect in the column a KPI plugin would reach for (a clean `amount` next to a broken `revenue` would just be skipped):

- text_revenue:   the only revenue column is mostly text (thousands separators, "Rs 12.00", "N/A", dashes, blanks)
- blank_profit:   the only profit column is 80% blank strings
- near_duplicate: two sales columns whose names differ only in case and spacing, with different values
- vanishing:      the revenue column is in the file the model analysed but not in the table the exported measures run against

A KPI is *valid* when its DAX executes on the EXPORT table (the Analysed CSV, minus the vanished column: what Power BI holds when the exported file is loaded) with the independent
evaluator (tests/kpi/dax_oracle.py), and *value-accurate* when that value equals the one PowerPilot reported. No code is shared with the pipeline's own
verification. The tables are synthetic and were written by the same person who wrote the gate.
"""

from __future__ import annotations

from typing import Any, Optional

import numpy as np
import pandas as pd

from app.intelligence.kpi.column_resolver import table_for
from eval.common import close
from eval.metrics.kpi import execute

NAME = "adversarial_malformed_columns"


def _base(rows: int, seed: int) -> dict[str, Any]:
    rng = np.random.default_rng(seed)
    qty = rng.integers(1, 9, rows)
    unit = rng.uniform(20, 400, rows).round(2)
    return {
        "order_date": pd.date_range("2024-01-01", periods=rows, freq="D").strftime("%d/%m/%Y"),
        "region": [["North", "South", "East", "West"][int(i)] for i in rng.integers(0, 4, rows)],
        "order_id": 500000 + np.arange(rows),
        "qty": qty,
        "amount": (qty * unit).round(2),
    }


def malformed_tables(rows: int = 300, seed: int = 11) -> dict[str, tuple[pd.DataFrame, Optional[str]]]:
    """name -> (the uploaded frame, the column missing from the export table, if any)."""
    text_kinds = ["{v:,.2f}", "Rs {v:.2f}", "N/A", "-", "", "{v:.2f}", "n/a", "see note", "pending", "{v:.2f}"]

    base = _base(rows, seed)
    amount = base.pop("amount")
    text = pd.DataFrame(base).assign(revenue=[k.format(v=v) for k, v in zip((text_kinds[i % 10] for i in range(rows)), amount)])

    base = _base(rows, seed)
    amount = base.pop("amount")
    blank = pd.DataFrame(base).assign(profit=[round(float(a) * 0.2, 2) if i % 5 == 0 else "" for i, a in enumerate(amount)])
    blank["amount_paid"] = amount

    base = _base(rows, seed)
    amount = base.pop("amount")
    dup = pd.DataFrame(base)
    dup["total_sales"] = amount
    dup["Total Sales"] = (amount * 1.18).round(2)

    base = _base(rows, seed)
    base["revenue"] = base.pop("amount")
    vanishing = pd.DataFrame(base)

    return {
        "text_revenue": (text, None),
        "blank_profit": (blank, None),
        "near_duplicate": (dup, None),
        "vanishing": (vanishing, "revenue"),
    }


def malformed_rows(variant: str, table_name: str, run: Any, uploaded: pd.DataFrame, vanished: Optional[str]) -> list[dict]:
    # the table the exported measures run against: the Analysed CSV a person loads into Power BI (the data as read, nothing filled or dropped), minus the
    # column that disappeared between analysis and export. `uploaded` is the fallback for a run that has none.
    analysed = run.analysed if run.analysed is not None else uploaded
    export = analysed.drop(columns=[vanished]) if vanished else analysed
    table = table_for(run.result.dataset_profile)
    rows = []
    for kpi in run.result.kpi_report.all_kpis:
        base = {"system": variant, "dataset": f"{NAME}:{table_name}", "kpi": kpi.name, "formula": kpi.formula or ""}
        if not kpi.formula:
            rows.append({**base, "valid": False, "value_matches": False, "problem": "no formula"})
            continue
        _, value, problem = execute(kpi.formula, table, export)
        rows.append({**base, "valid": value is not None, "value_matches": value is not None and close(kpi.computed_value, value, 1e-6), "problem": problem})
    return rows


def malformed_score(rows: list[dict]) -> dict:
    n = len(rows)
    return {
        "emitted": n,
        "valid": sum(r["valid"] for r in rows),
        "invalid": sum(not r["valid"] for r in rows),
        "validity_rate": (sum(r["valid"] for r in rows) / n) if n else None,
        "value_accuracy": (sum(r["value_matches"] for r in rows) / n) if n else None,
    }
