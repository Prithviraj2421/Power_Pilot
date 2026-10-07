"""Numbers the way the owner reads them: rupees with lakh/crore grouping when the data looks Indian, plain otherwise.

INR is detected from evidence and never assumed: a currency word in a column name (inr, rs, rupee), a GST column, or
Indian states/cities in a text column (with a 6-digit pincode, or several different ones). No evidence means no symbol
and ordinary 1,234,567 grouping.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Optional

import pandas as pd

from app.common.enums import PhysicalType
from app.common.keyword_match import matched_keywords

_CURRENCY_WORDS = ("inr", "rs", "rupee", "rupees", "rupya")
_GST_WORDS = ("gst", "gstin", "cgst", "sgst", "igst", "hsn")
_PINCODE_WORDS = ("pincode", "pin", "postal")
_PLACES = frozenset(
    p.lower()
    for p in (
        "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
        "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha",
        "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi",
        "Mumbai", "Pune", "Nagpur", "Nashik", "Bengaluru", "Bangalore", "Chennai", "Hyderabad", "Kolkata", "Ahmedabad", "Surat",
        "Jaipur", "Lucknow", "Kanpur", "Indore", "Bhopal", "Patna", "Vadodara", "Ludhiana", "Agra", "Thane", "Kochi", "Coimbatore",
        "Visakhapatnam", "Chandigarh", "Guwahati", "Noida", "Gurgaon", "Gurugram", "New Delhi",
    )
)
_MIN_PLACE_VALUES = 3


@dataclass(frozen=True)
class CurrencyGuess:
    code: Optional[str]  # "INR" or None
    evidence: tuple[str, ...] = ()


def detect_currency(columns: list[tuple[str, PhysicalType]], df: pd.DataFrame) -> CurrencyGuess:
    """INR when the data says so. ``columns`` are (name, physical type) of the frame's columns."""
    evidence: list[str] = []
    for name, _ in columns:
        words = matched_keywords(name, _CURRENCY_WORDS) | matched_keywords(name, _GST_WORDS)
        if words:
            evidence.append(f"the column '{name}' mentions {', '.join(sorted(words))}")
    strong = bool(evidence)

    pincode = False
    for name, _ in columns:
        if name in df.columns and matched_keywords(name, _PINCODE_WORDS):
            digits = pd.to_numeric(df[name], errors="coerce").dropna()
            if len(digits) and ((digits >= 100000) & (digits <= 999999)).mean() >= 0.95:
                pincode = True
                evidence.append(f"'{name}' holds 6-digit pincodes")
                break

    places = 0
    for name, kind in columns:
        if name not in df.columns or kind not in (PhysicalType.CATEGORICAL, PhysicalType.TEXT):
            continue
        values = {str(v).strip().lower() for v in df[name].dropna().unique()[:500]}
        found = values & _PLACES
        if found:
            places = max(places, len(found))
            evidence.append(f"'{name}' has Indian places ({', '.join(sorted(found)[:3])})")
    if strong or (pincode and places) or places >= _MIN_PLACE_VALUES:
        return CurrencyGuess("INR", tuple(evidence))
    return CurrencyGuess(None, tuple(evidence))


def _group_indian(integer_digits: str) -> str:
    if len(integer_digits) <= 3:
        return integer_digits
    head, tail = integer_digits[:-3], integer_digits[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts) + "," + tail


def group(value: float, decimals: int, indian: bool) -> str:
    """12,34,567.50 (Indian) or 1,234,567.50, with the minus sign in front."""
    sign = "-" if value < 0 else ""
    text = f"{abs(value):.{decimals}f}"
    whole, _, fraction = text.partition(".")
    grouped = _group_indian(whole) if indian else f"{int(whole):,}"
    return sign + grouped + (f".{fraction}" if fraction else "")


def format_value(value: float, kind: str, currency: Optional[str]) -> str:
    """``kind``: money | percent | count | number. Money in INR gets the rupee sign and lakh/crore grouping."""
    if not math.isfinite(value):
        return str(value)
    indian = currency == "INR"
    if kind == "percent":
        return f"{value:,.1f}%"
    # whole quantities read as whole numbers (476, not 476.00); money keeps its paise
    decimals = 0 if kind == "count" or abs(value) >= 1000 or (kind == "number" and float(value).is_integer()) else 2
    text = group(value, decimals, indian)
    if kind == "money" and indian:
        return ("-₹" + text[1:]) if text.startswith("-") else "₹" + text
    return text


def indian_words(value: float) -> Optional[str]:
    """'12.35 lakh' / '1.2 crore' for amounts of a lakh or more (money in INR), else None."""
    magnitude = abs(value)
    if magnitude >= 1e7:
        return f"{value / 1e7:,.2f} crore"
    if magnitude >= 1e5:
        return f"{value / 1e5:,.2f} lakh"
    return None
