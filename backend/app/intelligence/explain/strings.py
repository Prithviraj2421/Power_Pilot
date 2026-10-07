"""The fixed words of the explanation card, in English, Hindi and Marathi (static; needs a native speaker's review)."""

from __future__ import annotations

from typing import Any

SUPPORTED = ("en", "hi", "mr")

_S: dict[str, dict[str, str]] = {
    "t.question": {"en": "Question it answers", "hi": "यह किस सवाल का जवाब है", "mr": "हे कोणत्या प्रश्नाचे उत्तर आहे"},
    "t.how": {"en": "How we got it", "hi": "हमने यह कैसे निकाला", "mr": "आम्ही हे कसे काढले"},
    "t.rows": {"en": "Your own rows that went into it", "hi": "आपकी वे पंक्तियाँ जो इसमें गईं", "mr": "यात गेलेल्या तुमच्या ओळी"},
    "t.why": {"en": "Why we picked these columns", "hi": "हमने ये कॉलम क्यों चुने", "mr": "आम्ही हे स्तंभ का निवडले"},
    "t.left_out": {"en": "What we left out", "hi": "हमने क्या छोड़ा", "mr": "आम्ही काय सोडले"},
    "t.check": {"en": "Check it yourself", "hi": "ख़ुद जाँचें", "mr": "स्वतः तपासा"},
    "t.confidence": {"en": "How sure are we?", "hi": "हम कितने निश्चित हैं?", "mr": "आम्हाला किती खात्री आहे?"},
    "t.warnings": {"en": "Things to look at", "hi": "देखने लायक बातें", "mr": "पाहण्यासारख्या गोष्टी"},
    "t.usefulness": {"en": "Is it worth watching?", "hi": "क्या इसे देखना फ़ायदेमंद है?", "mr": "हे पाहणे फायद्याचे आहे का?"},
    "t.technical": {"en": "For the technical person", "hi": "तकनीकी व्यक्ति के लिए", "mr": "तांत्रिक व्यक्तीसाठी"},
    "level.high": {"en": "High", "hi": "ऊँची", "mr": "उच्च"},
    "level.medium": {"en": "Medium", "hi": "मध्यम", "mr": "मध्यम"},
    "level.low": {"en": "Low", "hi": "कम", "mr": "कमी"},
    "rows.summary": {
        "en": "{used} of your {total} rows went into this number.",
        "hi": "आपकी {total} पंक्तियों में से {used} इस संख्या में गईं।",
        "mr": "तुमच्या {total} ओळींपैकी {used} ओळी या आकड्यात गेल्या.",
    },
    "rows.note": {
        "en": "Row numbers refer to your cleaned data.",
        "hi": "पंक्ति संख्याएँ आपके साफ़ किए गए डेटा की हैं।",
        "mr": "ओळ क्रमांक तुमच्या स्वच्छ केलेल्या डेटाचे आहेत.",
    },
    "rows.none": {
        "en": "No rows went into this number.",
        "hi": "इस संख्या में कोई पंक्ति नहीं गई।",
        "mr": "या आकड्यात एकही ओळ गेली नाही.",
    },
    "left.nothing": {
        "en": "Nothing was left out: every row counted.",
        "hi": "कुछ भी नहीं छोड़ा गया: हर पंक्ति गिनी गई।",
        "mr": "काहीही सोडले नाही: प्रत्येक ओळ मोजली.",
    },
    "left.line": {
        "en": "{count} rows left out: {reason}.",
        "hi": "{count} पंक्तियाँ छोड़ी गईं: {reason}।",
        "mr": "{count} ओळी सोडल्या: {reason}.",
    },
    "left.examples": {"en": "For example rows {examples}.", "hi": "जैसे पंक्तियाँ {examples}।", "mr": "उदा. ओळी {examples}."},
    "why.chosen": {
        "en": "For the {role}, we used '{column}' because {why}.",
        "hi": "{role} के लिए हमने '{column}' लिया क्योंकि {why}।",
        "mr": "{role} साठी आम्ही '{column}' घेतले कारण {why}.",
    },
    "why.chosen_you": {
        "en": "For the {role}, we used '{column}' because you chose it.",
        "hi": "{role} के लिए हमने '{column}' लिया क्योंकि आपने इसे चुना।",
        "mr": "{role} साठी आम्ही '{column}' घेतले कारण तुम्ही ते निवडले.",
    },
    "why.chosen_none": {
        "en": "For the {role}, we used '{column}'.",
        "hi": "{role} के लिए हमने '{column}' लिया।",
        "mr": "{role} साठी आम्ही '{column}' घेतले.",
    },
    "why.not": {"en": "Not used: {why}.", "hi": "इस्तेमाल नहीं हुआ: {why}।", "mr": "वापरले नाही: {why}."},
    "check.best_month": {
        "en": "Does {value_text} sound right for {label}? That is the highest month for '{name}'.",
        "hi": "क्या {label} के लिए {value_text} सही लगता है? यह '{name}' का सबसे ऊँचा महीना है।",
        "mr": "{label} साठी {value_text} बरोबर वाटते का? हा '{name}' चा सर्वाधिक महिना आहे.",
    },
    "check.biggest": {
        "en": "Does {value_text} sound right for {label}? That is the biggest {dimension} for '{name}'.",
        "hi": "क्या {label} के लिए {value_text} सही लगता है? यह '{name}' का सबसे बड़ा {dimension} है।",
        "mr": "{label} साठी {value_text} बरोबर वाटते का? हा '{name}' चा सर्वात मोठा {dimension} आहे.",
    },
    "check.none": {
        "en": "There is no month or category with enough rows to build a check from.",
        "hi": "जाँच बनाने के लिए पर्याप्त पंक्तियों वाला कोई महीना या श्रेणी नहीं है।",
        "mr": "तपासणी बनवण्यासाठी पुरेशा ओळी असलेला कोणताही महिना किंवा गट नाही.",
    },
    "usefulness.score": {
        "en": "Usefulness score: {score}.",
        "hi": "उपयोगिता अंक: {score}।",
        "mr": "उपयुक्तता गुण: {score}.",
    },
}


def text(key: str, lang: str = "en", **params: Any) -> str:
    if lang not in SUPPORTED:
        raise ValueError(f"language must be one of {', '.join(SUPPORTED)}")
    return _S[key][lang].format(**params)
