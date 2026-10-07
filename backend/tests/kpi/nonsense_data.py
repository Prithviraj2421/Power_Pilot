"""A shop table full of numeric columns that must NOT be added up, next to ones that must."""

from __future__ import annotations

import numpy as np
import pandas as pd

from app.intelligence.entity_detector import EntityDetector
from app.intelligence.schema.schema_analyzer import SchemaAnalyzer

# column -> the aggregation class a person would give it
TRUTH = {
    "amount": "additive",
    "qty": "additive",
    "unit_price": "non_additive",
    "discount_pct": "non_additive",
    "rating": "non_additive",
    "stock_on_hand": "semi_additive",
    "phone": "identifier",
    "pincode": "identifier",
    "invoice_no": "identifier",
}


def nonsense_frame(rows_per_day: int = 24, days: int = 40, seed: int = 7) -> pd.DataFrame:
    """Daily sales lines: amount = qty x unit_price, a stock level per item per day, and identifiers stored as numbers."""
    rng = np.random.default_rng(seed)
    items = [f"Item {i:02d}" for i in range(12)]
    prices = {item: round(float(rng.uniform(20, 900)), 2) for item in items}
    rows = []
    for day in range(days):
        date = pd.Timestamp("2024-01-01") + pd.Timedelta(days=day)
        for n in range(rows_per_day):
            item = items[int(rng.integers(0, len(items)))]
            qty = int(rng.integers(1, 9))
            rows.append(
                {
                    "invoice_no": 100000 + day * rows_per_day + n,
                    "date": date,
                    "product": item,
                    "store": ["North", "South", "East"][int(rng.integers(0, 3))],
                    "qty": qty,
                    "unit_price": prices[item],
                    "amount": round(qty * prices[item], 2),
                    "discount_pct": round(float(rng.choice([0, 5, 10, 15])), 1),
                    "rating": float(rng.integers(1, 6)),
                    "stock_on_hand": float(200 - day * 3 - int(rng.integers(0, 20))),
                    "phone": int(9_000_000_000 + rng.integers(0, 999_999_999)),
                    "pincode": int(rng.choice([400001, 411001, 560001, 110001])),
                }
            )
    return pd.DataFrame(rows)


def profiled(df: pd.DataFrame, name: str = "shop.csv"):
    """(profile, entities) as the pipeline would hand them to the KPI engine."""
    profile = SchemaAnalyzer().analyze(df, dataset_name=name)
    entities = EntityDetector().detect(profile, df)
    return profile, entities
