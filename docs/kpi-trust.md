# Is it the right thing to calculate? Sensibility, usefulness, trace and the explanation card

`verify()` proves a KPI is *calculated* correctly. This layer asks whether it is the *right* thing to calculate, and explains
every KPI so someone who is not technical can understand it, check it against what they already know, and fix it.

## The three statuses of a KPI

| status | meaning | where it comes from |
|---|---|---|
| `verified` | the DAX and the data agree, and it computes | `intelligence/kpi/verification.py` (unchanged) |
| `sensible` | it makes sense to calculate it this way | `intelligence/kpi/sensibility.py`, run by `verify(..., additivity=)` |
| `useful` + `usefulness_score` | it varies, covers the rows, and is not a near-duplicate | `intelligence/kpi/usefulness.py` |

Only a KPI that is verified **and** sensible is shown or exported. A KPI that is correct but not sensible goes to `rejected_kpis`
with the reason; where there is a sensible alternative it is added as a new KPI that passes both gates itself.

## How a column may be aggregated (`kpi/additivity.py`)

Every numeric column is classified once, with all the evidence recorded (it feeds the explanation):

* **additive**: sales, amount, quantity, profit, cost. SUM is meaningful.
* **non-additive**: unit price, rate, %, discount, rating, age, score, calendar parts and coded categories. AVERAGE/MIN/MAX only.
* **semi-additive**: stock, balance, headcount. Added across items, but over time the *last value* is taken
  (`Measure.last_by`, DAX `LASTNONBLANK`, nested inside any filters because the filter arguments of one `CALCULATE` cannot see each other).
* **identifier**: ids, phone, pincode, invoice numbers. COUNT / DISTINCTCOUNT only.

Evidence is a weighted vote: whole words in the name (CamelCase is split first), value range (0-1, 0-100), the same value on every row of
the same item (price-like), `quantity x price ~ amount` (so the price is per item), few different whole numbers (a code), and the detected
type (weak). A refusal needs a firm class (`additivity_min_confidence`, 0.6); a shaky class only adds a warning, so a wrong guess
cannot silently delete a good KPI. A column nobody can judge stays additive at low confidence.

Flagged, not refused: a negative revenue or quantity total (refunds are real), a result equal to the row count, a percentage outside
0-100% that is not a share of its own whole (a loss-making expense ratio). A true share (part of the same column) outside 0-100% is refused.

## The decision trace (`kpi/trace.py`)

Recorded while the engine works, never written afterwards: the resolver logs every column it weighed for a role with its score and why
each loser lost; the classifier leaves its evidence; each gate records its verdict; rows used and skipped are counted (up to five example
row labels per reason). Reasons are structured (`code` + `params`, `kpi/reasons.py`), so the same trace renders in English, Hindi and
Marathi with no model. Hindi/Marathi are static translations and need a native speaker's review.

## The card

`GET /api/v1/datasets/{id}/kpis/{kpi_id}/explain?lang=en|hi|mr`, `.../rows` (page through the rows that went in),
`POST .../spot-check {answer}` and `POST .../fix {role, column, force?}`. The card is rendered from the trace and the frame the KPI
was verified on and from nothing else. The "check it yourself" fact is the KPI's own formula restricted to the best month (or, without
enough months, the biggest category). Money is written with rupee and lakh/crore grouping only when the data shows evidence of INR
(a currency or GST column name, or Indian places).

A model, when one is configured, may only *rephrase* the card; every number it writes must carry a card fact id and match its value,
unit and meaning, otherwise the plain card is returned.

## Fixes

A fix substitutes the owner's column for a role and re-runs both gates. A choice that cannot be calculated is never applied; one that makes
no sense is refused in plain words and applied only with `force`. Fixes and spot-check answers are stored in the registry
(`feedback_json`) and re-applied on every re-analysis, so the Power BI apply flow picks a fixed KPI up by id and checks it against the
engine like any other.

## Evaluation

`eval/` adds the `no_sensibility_gate` ablation, hand labels of every numeric column (`eval/aggregation_labels.json`, one annotator),
a nonsense-measure rate, a two-sided check of the classifier (unsafe columns refused, legitimate sums refused by mistake), and an
independent faithfulness check of every number on every card. See `eval/results/summary.md` and `eval/README.md` for the numbers and
their limits.
