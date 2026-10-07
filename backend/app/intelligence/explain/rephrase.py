"""Optional plain-language rewording (and Hindi/Marathi translation) of the card text by a model.

The card is complete and correct without it. When a model is configured it may only REPHRASE: every number it writes
must carry the id of a card fact and match that fact's value, unit and meaning (the same citation verifier the copilot
uses). If anything fails, or no model is configured, the un-rephrased card is returned and says so (``rephrased: false``).
"""

from __future__ import annotations

import copy
import json
import re
from typing import Any, Optional

from app.common.logger import get_logger
from app.core.config import Settings, get_settings
from app.intelligence.llm.facts import Fact
from app.intelligence.llm.llm_copilot import make_anthropic_client
from app.intelligence.llm.verifier import verify_citations

logger = get_logger("CardRephraser")

_LANGUAGE = {"en": "English", "hi": "Hindi", "mr": "Marathi"}
_UNIT = {"money": "currency", "percent": "percent", "count": "count", "number": "number"}

SYSTEM = (
    "You rewrite short explanations of a business number for a shopkeeper who has no technical knowledge. "
    "Use short, plain, friendly sentences in {language}. Do not add facts, advice or numbers of your own, and do not drop any. "
    "Every number you write must be copied exactly as given, and must be followed immediately by the tag of the fact it comes from, "
    "like 12,34,568 [F1]. Column names stay exactly as written. Reply with ONLY a JSON object with the same keys you were given, "
    "each value being the rewritten text."
)


def _fields(card: dict[str, Any]) -> dict[str, str]:
    """The texts that may be reworded, by a path the result is written back to."""
    fields = {"how": card["how"], "rows.summary": card["rows"]["summary"]}
    for i, item in enumerate(card["why_columns"]):
        fields[f"why.{i}"] = item["text"]
    if card["check"].get("kind") != "none":
        fields["check.question"] = card["check"]["question"]
    return fields


def _facts(card: dict[str, Any], kind: str) -> dict[str, Fact]:
    labels = {
        "value": f"{card['name']} (the KPI's value)",
        "rows_used": "rows that went into this number",
        "rows_total": "rows in your data",
        "spot_value": f"{card['name']} for the month or category in the check",
    }
    facts: dict[str, Fact] = {}
    for i, item in enumerate(card["facts"], start=1):
        key = item["key"]
        if key.startswith("left_out"):
            continue
        unit = "count" if key.startswith("rows") else _UNIT.get(kind, "number")
        facts[f"F{i}"] = Fact(f"F{i}", key, float(item["value"]), unit, labels.get(key, key))
    return facts


class CardRephraser:
    def __init__(self, settings: Optional[Settings] = None, client: Optional[Any] = None) -> None:
        self._settings = get_settings() if settings is None else settings
        self._client = client

    @property
    def enabled(self) -> bool:
        return self._client is not None or self._settings.llm_enabled

    def _get_client(self) -> Optional[Any]:
        if self._client is None and self._settings.llm_enabled:
            self._client = make_anthropic_client(self._settings)
        return self._client

    def rephrase(self, card: dict[str, Any], kind: str, lang: str = "en") -> dict[str, Any]:
        """The card with reworded text if every number checks out, else the card untouched (with the reason)."""
        client = self._get_client() if self.enabled else None
        if client is None:
            return {**card, "rephrased": False, "rephrase_note": "AI rewording is not configured on this server."}
        facts = _facts(card, kind)
        fields = _fields(card)
        sheet = "\n".join(f"{f.id}: {f.label} = {next(i['text'] for i in card['facts'] if i['key'] == f.key)}" for f in facts.values())
        try:
            reply = client.messages.create(
                model=self._settings.llm_model,
                max_tokens=self._settings.llm_max_tokens,
                system=SYSTEM.format(language=_LANGUAGE.get(lang, "English")),
                messages=[{"role": "user", "content": f"Facts:\n{sheet}\n\nTexts to rewrite (JSON):\n{json.dumps(fields, ensure_ascii=False)}"}],
            )
            raw = "".join(b.text for b in reply.content if getattr(b, "type", None) == "text")
            rewritten = json.loads(re.search(r"\{.*\}", raw, re.S).group(0))
            clean: dict[str, str] = {}
            for key in fields:
                text = rewritten.get(key)
                if not isinstance(text, str) or not text.strip():
                    return self._refused(card, f"the model left out '{key}'")
                verdict = verify_citations(text, facts)
                if not verdict.grounded:
                    return self._refused(card, verdict.summary)
                clean[key] = verdict.clean_text
        except Exception as exc:  # any failure leaves the correct, plain card in place
            logger.warning(f"rewording failed: {exc}")
            return self._refused(card, "the model's answer could not be used")

        out = copy.deepcopy(card)
        out["how"], out["rows"]["summary"] = clean["how"], clean["rows.summary"]
        for i, item in enumerate(out["why_columns"]):
            item["text"] = clean[f"why.{i}"]
        if "check.question" in clean:
            out["check"]["question"] = clean["check.question"]
        out["rephrased"] = True
        out["rephrase_note"] = "Reworded by an AI; every number in it was checked against the figures in this card."
        return out

    @staticmethod
    def _refused(card: dict[str, Any], why: str) -> dict[str, Any]:
        return {**card, "rephrased": False, "rephrase_note": f"Showing the original wording: {why}"}
