"""A KPI expression in plain words, in English, Hindi or Marathi.

The English output is identical to ``reverse.describe.describe`` (a test pins that), so there is one way of saying what a
formula does. Column names and values are inserted as they are.
"""

from __future__ import annotations

from app.intelligence.kpi.ir import Compare, DatePart, Expr, Filter, Measure, Op, Ratio

_OPS = {
    Op.SUM: {"en": "Sum of {c}", "hi": "{c} का कुल योग", "mr": "{c} ची एकूण बेरीज"},
    Op.AVERAGE: {"en": "Average of {c}", "hi": "{c} का औसत", "mr": "{c} ची सरासरी"},
    Op.MIN: {"en": "Smallest {c}", "hi": "सबसे छोटा {c}", "mr": "सर्वात लहान {c}"},
    Op.MAX: {"en": "Largest {c}", "hi": "सबसे बड़ा {c}", "mr": "सर्वात मोठा {c}"},
    Op.DISTINCT_COUNT: {"en": "Number of different {c}", "hi": "अलग-अलग {c} की संख्या", "mr": "वेगवेगळ्या {c} ची संख्या"},
    Op.COUNT: {"en": "Number of non-blank {c}", "hi": "{c} की गैर-खाली संख्या", "mr": "{c} ची रिकामी नसलेली संख्या"},
}
_ROWS = {"en": "Number of rows", "hi": "पंक्तियों की संख्या", "mr": "ओळींची संख्या"}
_COMPARE = {
    Compare.EQ: {"en": "is", "hi": "है", "mr": "आहे"},
    Compare.NE: {"en": "is not", "hi": "नहीं है", "mr": "नाही"},
    Compare.GT: {"en": "is above", "hi": "से ऊपर है", "mr": "पेक्षा जास्त आहे"},
    Compare.GE: {"en": "is at least", "hi": "कम से कम है", "mr": "किमान आहे"},
    Compare.LT: {"en": "is below", "hi": "से नीचे है", "mr": "पेक्षा कमी आहे"},
    Compare.LE: {"en": "is at most", "hi": "अधिकतम है", "mr": "कमाल आहे"},
    Compare.IN: {"en": "is one of", "hi": "इनमें से एक है", "mr": "यापैकी एक आहे"},
}
_PART = {
    DatePart.YEAR: {"en": "year", "hi": "वर्ष", "mr": "वर्ष"},
    DatePart.QUARTER: {"en": "quarter", "hi": "तिमाही", "mr": "तिमाही"},
    DatePart.MONTH: {"en": "month", "hi": "महीना", "mr": "महिना"},
}
_WHERE = {"en": " where ", "hi": ", केवल जहाँ ", "mr": ", फक्त जिथे "}
_AND = {"en": " and ", "hi": " और ", "mr": " आणि "}
_OF = {"en": "the {part} of {c}", "hi": "{c} का {part}", "mr": "{c} चा {part}"}
_LATEST = {
    "en": ", on the latest {d} that has a value (not added up over time)",
    "hi": ", {d} की आख़िरी तारीख़ पर जिसका मान है (समय के साथ जोड़ा नहीं गया)",
    "mr": ", {d} च्या शेवटच्या तारखेला ज्याचे मूल्य आहे (वेळेनुसार जोडलेले नाही)",
}
_DIVIDED = {"en": ", divided by ", "hi": ", को भाग दिया ", "mr": ", भागिले "}
_TIMES = {"en": " (times {s:g})", "hi": " (गुणा {s:g})", "mr": " (गुणिले {s:g})"}
_MINUS = {"en": ", minus ", "hi": ", घटा ", "mr": ", वजा "}


def _value(value: object) -> str:
    if isinstance(value, tuple):
        return ", ".join(_value(v) for v in value)
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def filter_words(flt: Filter, lang: str = "en") -> str:
    subject = _OF[lang].format(part=_PART[flt.part][lang], c=flt.column) if flt.part else flt.column
    return f"{subject} {_COMPARE[flt.compare][lang]} {_value(flt.value)}"


def _measure(measure: Measure, lang: str) -> str:
    if measure.op is Op.COUNT and measure.column is None:
        text = _ROWS[lang]
    else:
        text = _OPS[measure.op][lang].format(c=measure.column)
    if measure.filters:
        text += _WHERE[lang] + _AND[lang].join(filter_words(f, lang) for f in measure.filters)
    if measure.last_by:
        text += _LATEST[lang].format(d=measure.last_by)
    return text


def describe(expr: Expr, lang: str = "en") -> str:
    """One sentence a business user can check against their own books."""
    if isinstance(expr, Measure):
        return _measure(expr, lang)
    if isinstance(expr, Ratio):
        text = f"{describe(expr.numerator, lang)}{_DIVIDED[lang]}{describe(expr.denominator, lang)}"
        return text if expr.scale == 1 else text + _TIMES[lang].format(s=expr.scale)
    return f"{describe(expr.minuend, lang)}{_MINUS[lang]}{describe(expr.subtrahend, lang)}"
