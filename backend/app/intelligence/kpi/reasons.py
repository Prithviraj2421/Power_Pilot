"""Reasons as data: a stable ``code`` plus ``params``, rendered to words in English, Hindi or Marathi.

The decision trace stores reasons, never prose written afterwards. A reason's text is a pure function of its code and params,
so the same trace renders in every language without a model, and nothing in the words can disagree with what was recorded.
Column names, values and numbers are parameters: they are inserted as they are and never translated.
(The Hindi and Marathi templates are static translations that still need a native speaker's review.)
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

LANGUAGES = ("en", "hi", "mr")

_T: dict[str, dict[str, str]] = {
    # --- why a column was (not) picked for a role -------------------------------------------------------------------
    "pick.keyword": {
        "en": "its name has the word '{keyword}'",
        "hi": "इसके नाम में शब्द '{keyword}' है",
        "mr": "त्याच्या नावात '{keyword}' हा शब्द आहे",
    },
    "pick.entity": {
        "en": "its values look like {entity}",
        "hi": "इसके मान {entity} जैसे दिखते हैं",
        "mr": "त्याची मूल्ये {entity} सारखी दिसतात",
    },
    "pick.listed": {
        "en": "every numeric measure column gets its own KPI; this is '{column}'",
        "hi": "हर संख्यात्मक कॉलम का अपना KPI बनता है; यह '{column}' है",
        "mr": "प्रत्येक संख्यात्मक स्तंभाचा स्वतःचा KPI बनतो; हा '{column}' आहे",
    },
    "skip.listed_elsewhere": {
        "en": "'{column}' has its own KPI",
        "hi": "'{column}' का अपना KPI है",
        "mr": "'{column}' चा स्वतःचा KPI आहे",
    },
    "pick.set_by_you": {
        "en": "you chose '{column}'",
        "hi": "आपने '{column}' चुना",
        "mr": "तुम्ही '{column}' निवडले",
    },
    "skip.weaker_keyword": {
        "en": "'{column}' matched '{keyword}', a weaker match than '{chosen_keyword}'",
        "hi": "'{column}' '{keyword}' से मेल खाता है, जो '{chosen_keyword}' से कमज़ोर मेल है",
        "mr": "'{column}' '{keyword}' शी जुळते, पण हे '{chosen_keyword}' पेक्षा कमकुवत आहे",
    },
    "skip.weaker_entity": {
        "en": "'{column}' was recognised as {entity}, but '{chosen}' matched by name",
        "hi": "'{column}' को {entity} पहचाना गया, पर '{chosen}' नाम से मेल खाता है",
        "mr": "'{column}' ला {entity} ओळखले, पण '{chosen}' नावाने जुळते",
    },
    "skip.earlier_column": {
        "en": "'{chosen}' fitted equally well and comes first in the table",
        "hi": "'{chosen}' भी उतना ही ठीक बैठता है और तालिका में पहले आता है",
        "mr": "'{chosen}' तितकेच योग्य आहे आणि तक्त्यात आधी येते",
    },
    "skip.no_match": {
        "en": "'{column}' matched neither the words nor the type this role looks for",
        "hi": "'{column}' इस भूमिका के शब्दों या प्रकार से मेल नहीं खाता",
        "mr": "'{column}' या भूमिकेच्या शब्दांशी किंवा प्रकाराशी जुळत नाही",
    },
    "skip.not_summable": {
        "en": "'{column}': {why}; adding it up would be meaningless",
        "hi": "'{column}': {why}; इसे जोड़ना अर्थहीन होगा",
        "mr": "'{column}': {why}; याची बेरीज करणे अर्थहीन ठरेल",
    },
    # --- how a column may be aggregated (evidence kinds) ------------------------------------------------------------
    "ev.name_non_additive": {
        "en": "the name says {words}: a rate, price or score",
        "hi": "नाम में {words} है: यह दर, कीमत या स्कोर है",
        "mr": "नावात {words} आहे: हा दर, किंमत किंवा गुण आहे",
    },
    "ev.name_additive": {
        "en": "the name says {words}: a quantity that can be added up",
        "hi": "नाम में {words} है: यह जोड़ी जा सकने वाली मात्रा है",
        "mr": "नावात {words} आहे: बेरीज करता येणारी रक्कम/संख्या",
    },
    "ev.name_semi_additive": {
        "en": "the name says {words}: a level at a point in time",
        "hi": "नाम में {words} है: यह किसी समय का स्तर है",
        "mr": "नावात {words} आहे: ठराविक वेळेची पातळी",
    },
    "ev.name_identifier": {
        "en": "the name says {words}: a label, not a quantity",
        "hi": "नाम में {words} है: यह पहचान-संख्या है, मात्रा नहीं",
        "mr": "नावात {words} आहे: ही ओळख-संख्या आहे, प्रमाण नाही",
    },
    "ev.line_total_name": {
        "en": "the name says {words}: a line total, not a per-item price",
        "hi": "नाम में {words} है: यह पंक्ति का कुल है, प्रति-वस्तु कीमत नहीं",
        "mr": "नावात {words} आहे: ओळीची एकूण रक्कम, प्रति-वस्तू किंमत नाही",
    },
    "ev.range_fraction": {
        "en": "every value is between {min} and {max}, like a fraction or a percentage",
        "hi": "हर मान {min} और {max} के बीच है, जैसे भिन्न या प्रतिशत",
        "mr": "प्रत्येक मूल्य {min} ते {max} दरम्यान आहे, अपूर्णांक किंवा टक्केवारीसारखे",
    },
    "ev.range_percent": {
        "en": "every value is between {min} and {max} and the name suggests a percentage",
        "hi": "हर मान {min} और {max} के बीच है और नाम प्रतिशत जैसा है",
        "mr": "प्रत्येक मूल्य {min} ते {max} दरम्यान आहे आणि नाव टक्केवारी सुचवते",
    },
    "ev.flagged_identifier": {
        "en": "the data check marked it as an identifier",
        "hi": "डेटा जाँच ने इसे पहचान-संख्या चिह्नित किया",
        "mr": "डेटा तपासणीने ही ओळख-संख्या म्हणून नोंदवली",
    },
    "ev.unique_values": {
        "en": "almost every value is different, like a row number or an id",
        "hi": "लगभग हर मान अलग है, जैसे पंक्ति संख्या या आईडी",
        "mr": "जवळजवळ प्रत्येक मूल्य वेगळे आहे, ओळ क्रमांक किंवा आयडीसारखे",
    },
    "ev.fixed_digits": {
        "en": "every value has exactly {digits} digits, like a postal code or a phone number",
        "hi": "हर मान में ठीक {digits} अंक हैं, जैसे पिन कोड या फ़ोन नंबर",
        "mr": "प्रत्येक मूल्यात नेमके {digits} अंक आहेत, पिन कोड किंवा फोन नंबरसारखे",
    },
    "ev.name_count": {
        "en": "the name says {words}: a count",
        "hi": "नाम में {words} है: यह गिनती है",
        "mr": "नावात {words} आहे: ही मोजणी आहे",
    },
    "ev.few_codes": {
        "en": "only {distinct} different whole numbers, like a coded category",
        "hi": "केवल {distinct} अलग पूर्ण संख्याएँ, जैसे कोडित श्रेणी",
        "mr": "फक्त {distinct} वेगवेगळ्या पूर्ण संख्या, कोड केलेल्या गटासारख्या",
    },
    "ev.entity": {
        "en": "detected as {entity}",
        "hi": "{entity} के रूप में पहचाना गया",
        "mr": "{entity} म्हणून ओळखले",
    },
    "ev.repeats_per_item": {
        "en": "the value is the same on every row of the same '{item}' ({share:.0%} of {items} items)",
        "hi": "एक ही '{item}' की हर पंक्ति में मान समान है ({items} में से {share:.0%})",
        "mr": "एकाच '{item}' च्या प्रत्येक ओळीत मूल्य सारखेच आहे ({items} पैकी {share:.0%})",
    },
    "ev.unit_times_count": {
        "en": "'{count}' x this column gives '{total}' on nearly every row, so this is a per-item value",
        "hi": "'{count}' x यह कॉलम लगभग हर पंक्ति में '{total}' देता है, इसलिए यह प्रति-वस्तु मान है",
        "mr": "'{count}' x हा स्तंभ जवळजवळ प्रत्येक ओळीत '{total}' देतो, म्हणजे हे प्रति-वस्तू मूल्य आहे",
    },
    "ev.is_line_total": {
        "en": "it equals a quantity times a per-item column on nearly every row: a line total",
        "hi": "यह लगभग हर पंक्ति में मात्रा x प्रति-वस्तु कॉलम के बराबर है: पंक्ति का कुल",
        "mr": "हे जवळजवळ प्रत्येक ओळीत प्रमाण x प्रति-वस्तू स्तंभाएवढे आहे: ओळीची एकूण रक्कम",
    },
    "ev.is_count": {
        "en": "it is the quantity that a per-item column is multiplied by",
        "hi": "यह वह मात्रा है जिससे प्रति-वस्तु कॉलम गुणा होता है",
        "mr": "हे ते प्रमाण आहे ज्याने प्रति-वस्तू स्तंभाला गुणले जाते",
    },
    "ev.snapshot_no_date": {
        "en": "it looks like a stock level, but there is no date column, so it is one snapshot and adding items is fine",
        "hi": "यह स्टॉक जैसा लगता है, पर कोई तारीख कॉलम नहीं है, इसलिए यह एक ही स्थिति है और वस्तुओं को जोड़ना ठीक है",
        "mr": "हे साठ्यासारखे दिसते, पण तारीख स्तंभ नाही, म्हणजे ही एकच स्थिती आहे आणि वस्तूंची बेरीज योग्य आहे",
    },
    "ev.has_date": {
        "en": "the data has a date column, so this level is recorded over time",
        "hi": "डेटा में तारीख कॉलम है, इसलिए यह स्तर समय के साथ दर्ज है",
        "mr": "डेटामध्ये तारीख स्तंभ आहे, म्हणून ही पातळी वेळेनुसार नोंदली आहे",
    },
    "ev.no_evidence": {
        "en": "nothing in the name or the values says how to aggregate it, so it is treated as a quantity",
        "hi": "नाम या मानों से कुछ पता नहीं चलता, इसलिए इसे मात्रा माना गया",
        "mr": "नाव किंवा मूल्यांवरून काही कळत नाही, म्हणून हे प्रमाण मानले",
    },
    "class.non_additive": {
        "en": "a per-item value (price, rate, score)",
        "hi": "प्रति-वस्तु मान (कीमत, दर, स्कोर)",
        "mr": "प्रति-वस्तू मूल्य (किंमत, दर, गुण)",
    },
    "class.identifier": {
        "en": "a label (id, phone, code)",
        "hi": "पहचान-संख्या (आईडी, फ़ोन, कोड)",
        "mr": "ओळख-संख्या (आयडी, फोन, कोड)",
    },
    # --- gates ------------------------------------------------------------------------------------------------------
    "correct.ok": {
        "en": "the DAX formula and the data agree: {note}",
        "hi": "DAX सूत्र और डेटा एक-दूसरे से मेल खाते हैं: {note}",
        "mr": "DAX सूत्र आणि डेटा जुळतात: {note}",
    },
    "correct.fail": {
        "en": "could not be proven: {note}",
        "hi": "सिद्ध नहीं हो सका: {note}",
        "mr": "सिद्ध करता आले नाही: {note}",
    },
    "sensible.ok": {
        "en": "the way it is calculated makes sense for these columns",
        "hi": "इन कॉलमों के लिए गणना का तरीका उचित है",
        "mr": "या स्तंभांसाठी मोजण्याची पद्धत योग्य आहे",
    },
    "sensible.sum_non_additive": {
        "en": "'{column}' is {why}; adding it up would count the same thing again and again. Use the average instead",
        "hi": "'{column}' {why} है; इसे जोड़ने से एक ही चीज़ बार-बार गिनी जाएगी। इसके बजाय औसत लें",
        "mr": "'{column}' {why} आहे; बेरीज केल्यास तीच गोष्ट पुन्हा पुन्हा मोजली जाईल. त्याऐवजी सरासरी घ्या",
    },
    "sensible.sum_identifier": {
        "en": "'{column}' is a label ({why}); adding labels means nothing. Count the different values instead",
        "hi": "'{column}' पहचान-संख्या है ({why}); इन्हें जोड़ना अर्थहीन है। अलग-अलग मान गिनें",
        "mr": "'{column}' ही ओळख-संख्या आहे ({why}); त्यांची बेरीज अर्थहीन आहे. वेगळी मूल्ये मोजा",
    },
    "sensible.last_value": {
        "en": "'{column}' is a level over time, so the total uses the latest '{date}' that has a value instead of adding every day",
        "hi": "'{column}' समय के साथ का स्तर है, इसलिए कुल हर दिन जोड़ने के बजाय '{date}' की आख़िरी उपलब्ध तारीख़ से लिया गया",
        "mr": "'{column}' ही वेळेनुसार पातळी आहे, म्हणून बेरीज प्रत्येक दिवस जोडण्याऐवजी '{date}' च्या शेवटच्या उपलब्ध तारखेवरून घेतली",
    },
    "sensible.share_range": {
        "en": "a share or percentage must be between 0% and 100%, but this is {value}",
        "hi": "हिस्सा या प्रतिशत 0% से 100% के बीच होना चाहिए, पर यह {value} है",
        "mr": "हिस्सा किंवा टक्केवारी 0% ते 100% दरम्यान हवी, पण ही {value} आहे",
    },
    "sensible.negative_total": {
        "en": "the total of '{column}' is negative ({value}); this can be real (refunds, returns) but check it",
        "hi": "'{column}' का कुल ऋणात्मक है ({value}); यह सच हो सकता है (रिफ़ंड, वापसी) पर जाँच लें",
        "mr": "'{column}' ची बेरीज ऋण आहे ({value}); हे खरे असू शकते (परतावा) पण तपासा",
    },
    "sensible.equals_row_count": {
        "en": "the result ({value}) is exactly the number of rows, so this may just be counting rows",
        "hi": "परिणाम ({value}) ठीक पंक्तियों की संख्या के बराबर है, शायद यह सिर्फ़ पंक्तियाँ गिन रहा है",
        "mr": "निकाल ({value}) नेमका ओळींच्या संख्येइतका आहे, कदाचित हे फक्त ओळी मोजत आहे",
    },
    "sensible.unsure_class": {
        "en": "'{column}' may be {klass}, but PowerPilot is not sure enough ({confidence:.0%}) to refuse",
        "hi": "'{column}' शायद {klass} हो, पर PowerPilot मना करने जितना पक्का ({confidence:.0%}) नहीं है",
        "mr": "'{column}' कदाचित {klass} असेल, पण नकार देण्याइतके PowerPilot ला खात्री ({confidence:.0%}) नाही",
    },
    "fallback.generic": {
        "en": "added because the {domain} KPIs found only {found}: a generic KPI for one numeric column",
        "hi": "जोड़ा गया क्योंकि {domain} के KPI सिर्फ़ {found} मिले: एक संख्यात्मक कॉलम का सामान्य KPI",
        "mr": "जोडले कारण {domain} चे KPI फक्त {found} सापडले: एका संख्यात्मक स्तंभाचा सामान्य KPI",
    },
    "proposal.replaced": {
        "en": "replaced '{old}' with '{new}': {why}",
        "hi": "'{old}' की जगह '{new}' रखा गया: {why}",
        "mr": "'{old}' ऐवजी '{new}' ठेवले: {why}",
    },
    "engine.agree": {
        "en": "Power BI's own engine returned the same value",
        "hi": "Power BI के अपने इंजन ने वही मान दिया",
        "mr": "Power BI च्या स्वतःच्या इंजिनने तोच आकडा दिला",
    },
    "engine.disagree": {
        "en": "Power BI's engine disagreed: {note}",
        "hi": "Power BI के इंजन ने सहमति नहीं जताई: {note}",
        "mr": "Power BI च्या इंजिनने सहमती दिली नाही: {note}",
    },
    # --- rows left out ----------------------------------------------------------------------------------------------
    "rows.blank": {
        "en": "'{column}' is empty on these rows",
        "hi": "इन पंक्तियों में '{column}' खाली है",
        "mr": "या ओळींमध्ये '{column}' रिकामे आहे",
    },
    "rows.not_number": {
        "en": "'{column}' is not a number on these rows",
        "hi": "इन पंक्तियों में '{column}' संख्या नहीं है",
        "mr": "या ओळींमध्ये '{column}' संख्या नाही",
    },
    "rows.filtered_out": {
        "en": "they do not meet the condition: {condition}",
        "hi": "ये शर्त पूरी नहीं करतीं: {condition}",
        "mr": "या अटीची पूर्तता करत नाहीत: {condition}",
    },
    "rows.not_latest": {
        "en": "they are not on the latest '{date}' with a value ({latest})",
        "hi": "ये '{date}' की आख़िरी तारीख़ ({latest}) पर नहीं हैं",
        "mr": "या '{date}' च्या शेवटच्या तारखेला ({latest}) नाहीत",
    },
    # --- usefulness -------------------------------------------------------------------------------------------------
    "use.varies": {
        "en": "it differs across '{dimension}' (spread {cv:.0%} of its average)",
        "hi": "यह '{dimension}' के बीच बदलता है (औसत का {cv:.0%} फैलाव)",
        "mr": "हे '{dimension}' नुसार बदलते (सरासरीच्या {cv:.0%} फरक)",
    },
    "use.varies_over_time": {
        "en": "it changes from month to month (spread {cv:.0%} of its average)",
        "hi": "यह हर महीने बदलता है (औसत का {cv:.0%} फैलाव)",
        "mr": "हे महिन्यागणिक बदलते (सरासरीच्या {cv:.0%} फरक)",
    },
    "use.constant": {
        "en": "it is the same everywhere, so it tells you nothing",
        "hi": "यह हर जगह एक जैसा है, इसलिए कुछ नहीं बताता",
        "mr": "हे सर्वत्र सारखेच आहे, म्हणून काही सांगत नाही",
    },
    "use.low_variation": {
        "en": "it barely changes ({cv:.1%} spread)",
        "hi": "यह मुश्किल से बदलता है ({cv:.1%} फैलाव)",
        "mr": "हे क्वचितच बदलते ({cv:.1%} फरक)",
    },
    "use.few_groups": {
        "en": "there are too few groups or months to tell whether it varies",
        "hi": "यह तय करने के लिए समूह या महीने बहुत कम हैं कि यह बदलता है या नहीं",
        "mr": "हे बदलते का ते ठरवण्यासाठी गट किंवा महिने खूप कमी आहेत",
    },
    "use.coverage": {
        "en": "it uses {share:.0%} of the rows",
        "hi": "यह {share:.0%} पंक्तियों का उपयोग करता है",
        "mr": "हे {share:.0%} ओळी वापरते",
    },
    "use.sparse": {
        "en": "it uses only {share:.0%} of the rows; the rest are blank in its columns",
        "hi": "यह सिर्फ़ {share:.0%} पंक्तियों का उपयोग करता है; बाकी इसके कॉलमों में खाली हैं",
        "mr": "हे फक्त {share:.0%} ओळी वापरते; बाकीच्या त्याच्या स्तंभांत रिकाम्या आहेत",
    },
    "use.duplicate_of": {
        "en": "it moves together with '{other}' (correlation {corr:.2f}), which is simpler, so it adds little",
        "hi": "यह '{other}' के साथ-साथ चलता है (सहसंबंध {corr:.2f}), जो सरल है, इसलिए यह कम जोड़ता है",
        "mr": "हे '{other}' सोबत चालते (सहसंबंध {corr:.2f}), जे सोपे आहे, म्हणून यात फारशी भर नाही",
    },
    # --- fixes ------------------------------------------------------------------------------------------------------
    "fix.set_by_you": {
        "en": "you set the {role} column to '{column}'",
        "hi": "आपने {role} कॉलम '{column}' रखा",
        "mr": "तुम्ही {role} स्तंभ '{column}' ठेवला",
    },
    "fix.forced": {
        "en": "you used it even though: {why}",
        "hi": "आपने इसे फिर भी इस्तेमाल किया, जबकि: {why}",
        "mr": "तुम्ही तरीही वापरले, जरी: {why}",
    },
    # --- confidence -------------------------------------------------------------------------------------------------
    "conf.engine_agreed": {
        "en": "Power BI's engine agreed with the number",
        "hi": "Power BI के इंजन ने इस संख्या से सहमति जताई",
        "mr": "Power BI च्या इंजिनने या आकड्याशी सहमती दिली",
    },
    "conf.sensible": {
        "en": "the way it is added up makes sense",
        "hi": "इसे जोड़ने का तरीका उचित है",
        "mr": "बेरजेची पद्धत योग्य आहे",
    },
    "conf.warnings": {
        "en": "there is a warning to look at",
        "hi": "देखने लायक एक चेतावनी है",
        "mr": "पाहण्यासारखा एक इशारा आहे",
    },
    "conf.useful": {
        "en": "it varies enough to be informative",
        "hi": "यह इतना बदलता है कि जानकारी देता है",
        "mr": "हे पुरेसे बदलते, म्हणून माहितीपूर्ण आहे",
    },
    "conf.not_useful": {
        "en": "it may not tell you much (see usefulness)",
        "hi": "यह ज़्यादा कुछ नहीं बताता (उपयोगिता देखें)",
        "mr": "हे फारसे काही सांगत नाही (उपयुक्तता पहा)",
    },
    "conf.column_unsure": {
        "en": "PowerPilot was not sure which column to use",
        "hi": "PowerPilot को पक्का नहीं था कि कौन सा कॉलम लेना है",
        "mr": "कोणता स्तंभ घ्यायचा याची PowerPilot ला खात्री नव्हती",
    },
    "conf.you_set": {
        "en": "you chose the column",
        "hi": "कॉलम आपने चुना",
        "mr": "स्तंभ तुम्ही निवडला",
    },
}


class _Missing(defaultdict):
    def __missing__(self, key: str) -> str:
        return "{" + key + "}"


def known_codes() -> frozenset[str]:
    return frozenset(_T)


@dataclass(frozen=True)
class Reason:
    """Why something happened, as ``code`` + ``params``. ``text`` is the English rendering, kept so JSON clients need no catalogue."""

    code: str
    params: dict[str, Any] = field(default_factory=dict)
    text: str = ""

    def render(self, lang: str = "en") -> str:
        return render(self.code, self.params, lang)

    def to_dict(self) -> dict[str, Any]:
        return {"code": self.code, "params": self.params, "text": self.text}


def render(code: str, params: dict[str, Any], lang: str = "en") -> str:
    templates = _T[code]
    template = templates.get(lang) or templates["en"]
    return template.format_map(_Missing(str, {k: _plain(v) if isinstance(v, (list, tuple)) else v for k, v in params.items()}))


def _plain(value: Any) -> str:
    return ", ".join(repr(str(v)) for v in value)


def reason(code: str, **params: Any) -> Reason:
    if code not in _T:
        raise KeyError(f"unknown reason code {code!r}")
    return Reason(code, params, render(code, params, "en"))
