"""The stable key of a KPI (a slug of its name), shared by KPI ids, fixes and feedback."""

from __future__ import annotations

import re


def kpi_key(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
