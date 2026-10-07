"""A DAX measure, line by line, each line with what it means in plain words.

The lines are made by parsing the ACTUAL DAX text (the compiler's output), not by re-describing the expression, so the
translation cannot drift from the formula: joining the ``code`` of every line gives back the DAX (a test checks it).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

_TOKEN = re.compile(
    r"""\s*(?:
        (?P<ref>'(?:[^']|'')+'\[(?:[^\]]|\]\])+\])
      | (?P<table>'(?:[^']|'')+')
      | (?P<string>"(?:[^"]|"")*")
      | (?P<number>\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)
      | (?P<name>[A-Za-z_][A-Za-z_0-9]*)
      | (?P<op><>|<=|>=|=|<|>|-|\*|\(|\)|,|\{|\})
    )""",
    re.VERBOSE,
)
_REF = re.compile(r"'((?:[^']|'')+)'\[((?:[^\]]|\]\])+)\]")

_T = {
    "SUM": {"en": "Add up {c}", "hi": "{c} का योग करें", "mr": "{c} ची बेरीज करा"},
    "AVERAGE": {"en": "Take the average of {c}", "hi": "{c} का औसत लें", "mr": "{c} ची सरासरी घ्या"},
    "MIN": {"en": "Take the smallest {c}", "hi": "सबसे छोटा {c} लें", "mr": "सर्वात लहान {c} घ्या"},
    "MAX": {"en": "Take the largest {c}", "hi": "सबसे बड़ा {c} लें", "mr": "सर्वात मोठा {c} घ्या"},
    "DISTINCTCOUNT": {"en": "Count the different values of {c}", "hi": "{c} के अलग-अलग मान गिनें", "mr": "{c} ची वेगवेगळी मूल्ये मोजा"},
    "COUNTA": {"en": "Count the rows where {c} is not empty", "hi": "वे पंक्तियाँ गिनें जहाँ {c} खाली नहीं है", "mr": "ज्या ओळींत {c} रिकामे नाही त्या मोजा"},
    "COUNTROWS": {"en": "Count the rows of {c}", "hi": "{c} की पंक्तियाँ गिनें", "mr": "{c} च्या ओळी मोजा"},
    "DIVIDE": {
        "en": "Divide the first by the second (empty if the second is zero or empty):",
        "hi": "पहले को दूसरे से भाग दें (दूसरा शून्य या खाली हो तो खाली):",
        "mr": "पहिल्याला दुसऱ्याने भागा (दुसरे शून्य किंवा रिकामे असल्यास रिकामे):",
    },
    "CALCULATE": {
        "en": "Work out the first part, but only for the rows that fit the conditions after it:",
        "hi": "पहला भाग निकालें, लेकिन केवल उन पंक्तियों के लिए जो इसके बाद की शर्तों पर खरी उतरती हैं:",
        "mr": "पहिला भाग काढा, पण फक्त त्या ओळींसाठी ज्या त्यानंतरच्या अटी पूर्ण करतात:",
    },
    "LASTNONBLANK": {
        "en": "Keep only the latest {c} that has a value, judged by:",
        "hi": "केवल {c} की आख़िरी तारीख़ रखें जिसका मान है, इसके आधार पर:",
        "mr": "फक्त {c} ची शेवटची तारीख ठेवा ज्याला मूल्य आहे, यावरून:",
    },
    "-": {"en": "minus", "hi": "घटा", "mr": "वजा"},
    "*": {"en": "times", "hi": "गुणा", "mr": "गुणिले"},
    "(": {"en": "", "hi": "", "mr": ""},
}
_CMP = {
    "=": {"en": "is", "hi": "है", "mr": "आहे"},
    "<>": {"en": "is not", "hi": "नहीं है", "mr": "नाही"},
    ">": {"en": "is above", "hi": "से ऊपर है", "mr": "पेक्षा जास्त आहे"},
    ">=": {"en": "is at least", "hi": "कम से कम है", "mr": "किमान आहे"},
    "<": {"en": "is below", "hi": "से नीचे है", "mr": "पेक्षा कमी आहे"},
    "<=": {"en": "is at most", "hi": "अधिकतम है", "mr": "कमाल आहे"},
    "IN": {"en": "is one of", "hi": "इनमें से एक है", "mr": "यापैकी एक आहे"},
}
_PART = {
    "YEAR": {"en": "the year of {c}", "hi": "{c} का वर्ष", "mr": "{c} चे वर्ष"},
    "QUARTER": {"en": "the quarter of {c}", "hi": "{c} की तिमाही", "mr": "{c} ची तिमाही"},
    "MONTH": {"en": "the month of {c}", "hi": "{c} का महीना", "mr": "{c} चा महिना"},
}
_ROWS_WHERE = {"en": "only rows where {s} {o} {v}", "hi": "केवल वे पंक्तियाँ जहाँ {s} {v} {o}", "mr": "फक्त ज्या ओळींत {s} {v} {o}"}


@dataclass(frozen=True)
class Line:
    indent: int
    code: str
    text: str

    def to_dict(self) -> dict[str, Any]:
        return {"indent": self.indent, "code": self.code, "text": self.text}


def _tokens(text: str) -> list[tuple[str, str]]:
    out, pos = [], 0
    while pos < len(text):
        match = _TOKEN.match(text, pos)
        if not match or match.end() == pos:
            raise ValueError(f"cannot read DAX at {text[pos:pos + 20]!r}")
        pos = match.end()
        out.append((match.lastgroup, match.group(match.lastgroup)))
    return out


class _Parser:
    def __init__(self, text: str) -> None:
        self.tokens, self.pos = _tokens(text), 0

    def peek(self) -> tuple[str, str]:
        return self.tokens[self.pos] if self.pos < len(self.tokens) else ("end", "")

    def take(self) -> tuple[str, str]:
        token = self.peek()
        self.pos += 1
        return token

    def argument(self) -> Any:
        left = self.additive()
        kind, value = self.peek()
        if value in ("=", "<>", "<", "<=", ">", ">="):
            self.take()
            return ("cmp", value, left, self.additive())
        if kind == "name" and value == "IN":
            self.take()
            self.take()  # {
            items = [self.additive()]
            while self.peek()[1] == ",":
                self.take()
                items.append(self.additive())
            self.take()  # }
            return ("in", left, items)
        return left

    def additive(self) -> Any:
        node = self.multiplicative()
        while self.peek()[1] == "-":
            self.take()
            node = ("bin", "-", node, self.multiplicative())
        return node

    def multiplicative(self) -> Any:
        node = self.primary()
        while self.peek()[1] == "*":
            self.take()
            node = ("bin", "*", node, self.primary())
        return node

    def primary(self) -> Any:
        kind, value = self.take()
        if kind in ("number", "string", "ref", "table"):
            return ("atom", kind, value)
        if value == "(":
            node = self.additive()
            self.take()
            return ("paren", node)
        if value == "-":
            return ("neg", self.primary())
        if kind == "name" and self.peek()[1] == "(":
            self.take()
            args = []
            if self.peek()[1] != ")":
                args.append(self.argument())
                while self.peek()[1] == ",":
                    self.take()
                    args.append(self.argument())
            self.take()
            return ("call", value, args)
        if kind == "name":
            return ("atom", "name", value)
        raise ValueError(f"unexpected {value!r}")


def _column(node: Any) -> str:
    """The column (or table) a node names, for use in a sentence."""
    if node[0] == "atom" and node[1] == "ref":
        return _REF.fullmatch(node[2]).group(2).replace("]]", "]")
    if node[0] == "atom" and node[1] == "table":
        return node[2][1:-1].replace("''", "'")
    return "?"


def _code(node: Any) -> str:
    """The DAX text of a node, without line breaks."""
    kind = node[0]
    if kind == "atom":
        return node[2]
    if kind == "neg":
        return "-" + _code(node[1])
    if kind == "paren":
        return "(" + _code(node[1]) + ")"
    if kind == "bin":
        return f"{_code(node[2])} {node[1]} {_code(node[3])}"
    if kind == "cmp":
        return f"{_code(node[2])} {node[1]} {_code(node[3])}"
    if kind == "in":
        return f"{_code(node[1])} IN {{{', '.join(_code(i) for i in node[2])}}}"
    return f"{node[1]}({', '.join(_code(a) for a in node[2])})"


def _is_leaf(node: Any) -> bool:
    return node[0] == "atom" or (node[0] == "call" and all(a[0] == "atom" for a in node[2]))


def _subject(node: Any, lang: str) -> str:
    if node[0] == "call" and node[1] in _PART:
        return _PART[node[1]][lang].format(c=_column(node[2][0]))
    return _column(node)


def _literal(node: Any) -> str:
    if node[0] == "atom" and node[1] == "string":
        return node[2][1:-1].replace('""', '"')
    return _code(node)


def _filter_text(node: Any, lang: str) -> str:
    if node[0] == "cmp":
        subject, operator, value = _subject(node[2], lang), _CMP[node[1]][lang], _literal(node[3])
    else:
        subject, operator = _subject(node[1], lang), _CMP["IN"][lang]
        value = ", ".join(_literal(i) for i in node[2])
    return _ROWS_WHERE[lang].format(s=subject, o=operator, v=value)


def _leaf_text(node: Any, lang: str) -> str:
    if node[0] == "atom":
        return ""
    template = _T.get(node[1].upper())
    if template is None:
        return ""
    column = _column(node[2][0]) if node[2] else ""
    return template[lang].format(c=column)


def _emit(node: Any, indent: int, lang: str, out: list[Line], suffix: str = "", filter_context: bool = False) -> None:
    kind = node[0]
    if filter_context and kind in ("cmp", "in"):
        out.append(Line(indent, _code(node) + suffix, _filter_text(node, lang)))
    elif _is_leaf(node):
        out.append(Line(indent, _code(node) + suffix, _leaf_text(node, lang)))
    elif kind == "bin":
        _emit(node[2], indent, lang, out)
        out.append(Line(indent, node[1], _T[node[1]][lang]))
        _emit(node[3], indent, lang, out, suffix)
    elif kind == "neg":
        out.append(Line(indent, "-", _T["-"][lang]))
        _emit(node[1], indent, lang, out, suffix)
    elif kind == "paren":
        out.append(Line(indent, "(", ""))
        _emit(node[1], indent + 1, lang, out)
        out.append(Line(indent, ")" + suffix, ""))
    elif kind == "call":
        name, args = node[1], node[2]
        template = _T.get(name.upper())
        column = _column(args[0]) if args and args[0][0] == "atom" else ""
        out.append(Line(indent, f"{name}(", template[lang].format(c=column) if template else ""))
        for position, arg in enumerate(args):
            last = position == len(args) - 1
            _emit(arg, indent + 1, lang, out, "" if last else ",", filter_context=name.upper() == "CALCULATE" and position > 0)
        out.append(Line(indent, ")" + suffix, ""))
    else:  # a bare comparison outside CALCULATE
        out.append(Line(indent, _code(node) + suffix, ""))


def translate(dax: str, lang: str = "en") -> list[Line]:
    """The DAX as indented lines of (code, plain words). Joining every ``code`` (ignoring spaces) gives the DAX back."""
    parser = _Parser(dax)
    node = parser.argument()
    if parser.peek()[0] != "end":
        raise ValueError("trailing text in DAX")
    lines: list[Line] = []
    _emit(node, 0, lang, lines)
    return lines
