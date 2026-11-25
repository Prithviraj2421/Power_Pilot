# PowerPilot benchmark results

25 datasets. Every rate is the mean of per-dataset rates unless stated.

## Semantic types and domain

Column accuracy counts `unknown` as a class; F1 is over the columns that mean something. Domain ECE uses 5 bins because there are only a few dozen datasets.

| system | datasets | column accuracy | F1 (labelled columns) | column ECE | domain accuracy | domain ECE (5 bins) |
|---|---|---|---|---|---|---|
| full | 25 | 86.6% | 63.2% | 0.144 | 36.0% | 0.110 |
| raw_llm | not run |  |  |  |  |  |

## KPIs

Validity and value accuracy are checked by an independent DAX evaluator. Recovery compares against hand-written pandas on the raw file.

| system | datasets | validity (refs exist and executes) | value accuracy | hand-computed KPIs recovered |
|---|---|---|---|---|
| full | 25 | 100.0% | 100.0% | 43.5% |
| no_kpi_verifier | 25 | 100.0% | 100.0% | 43.5% |
| no_sensibility_gate | 25 | 99.2% | 99.2% | 32.0% |
| raw_llm | not run |  |  |  |

## Nonsense measures

A nonsense measure is a KPI whose DAX is SUM over a column the hand labels (eval/aggregation.py, single annotator) call non-additive or an identifier, or over a level over time without its last value. `no_sensibility_gate` is the previous behaviour.

| system | data | KPIs emitted | nonsense measures | rate (pooled) | rate (mean of datasets) |
|---|---|---|---|---|---|
| full | 25 datasets | 332 | 54 | 16.3% | 19.6% |
| full | adversarial shop table | 10 | 0 | 0.0% | 0.0% |
| no_sensibility_gate | 25 datasets | 335 | 192 | 57.3% | 49.6% |
| no_sensibility_gate | adversarial shop table | 11 | 5 | 45.5% | 35.7% |

## Malformed columns (adversarial)

Four synthetic tables (`eval/metrics/malformed.py`), each with one defect in the only column a plugin would use: mostly-text revenue, mostly-blank profit, two columns whose names differ only in case and spacing, and a revenue column that is in the analysed file but not in the table the exported measures run against. A KPI is valid when its DAX executes on that export table under the independent evaluator. `no_kpi_verifier` is the verification gate removed. Synthetic tables written by the person who wrote the gate: they show where the gate can matter, not how often.

| system | table (one defect each) | KPIs emitted | valid on the export table | invalid | validity | value accuracy | KPIs the gate rejected |
|---|---|---|---|---|---|---|---|
| full | blank_profit | 2 | 2 | 0 | 100.0% | 100.0% | 2 |
| no_kpi_verifier | blank_profit | 3 | 3 | 0 | 100.0% | 100.0% | 0 |
| full | near_duplicate | 3 | 3 | 0 | 100.0% | 100.0% | 0 |
| no_kpi_verifier | near_duplicate | 3 | 3 | 0 | 100.0% | 100.0% | 0 |
| full | text_revenue | 2 | 2 | 0 | 100.0% | 100.0% | 0 |
| no_kpi_verifier | text_revenue | 2 | 2 | 0 | 100.0% | 100.0% | 0 |
| full | vanishing | 2 | 1 | 1 | 50.0% | 50.0% | 0 |
| no_kpi_verifier | vanishing | 2 | 1 | 1 | 50.0% | 50.0% | 0 |

## Write-back engine check (SIMULATED engine)

**Simulated engine, not Power BI.** The engine is the independent DAX evaluator run on a table made to differ from the one PowerPilot analysed (`eval/metrics/engine_check.py`); the check is the product's own `disagreement()`. It shows the check refuses whenever the engine's value differs for these divergences, and refuses nothing for a correct engine (control). It says nothing about how often a real Power BI differs: that needs the manual run on Power BI Desktop. `raw_upload` is the file before cleaning, pooled over the 25 datasets.

| engine sees | KPIs | wrong measures written without the check | wrong measures written with the check | refused | refused although the engine agreed |
|---|---|---|---|---|---|
| control | 332 | 0 | 0 | 0 | 0 |
| blank_as_zero | 332 | 2 | 0 | 2 | 0 |
| stale_rows | 332 | 327 | 0 | 327 | 0 |
| raw_upload | 332 | 1 | 0 | 1 | 0 |

## Additivity classifier (both sides)

A column is refused when the classifier is firm it must not be added up. Pooled over hand-labelled numeric columns (ambiguous ones excluded). The word lists and the few-codes rule were extended after a first run showed which columns slipped through (that run: 97 of 329 emitted KPIs were nonsense measures, 29.5%), so the rates here are tuned on this labelled set and are optimistic for other data.

| data | columns that must not be summed | refused | recall | columns that may be summed | refused wrongly | false-refusal rate |
|---|---|---|---|---|---|---|
| 25 datasets | 215 | 161 | 74.9% | 115 | 2 | 1.7% |
| adversarial shop table | 12 | 12 | 100.0% | 4 | 0 | 0.0% |

## Explanation faithfulness

Every number in every sentence of every card (English, Hindi, Marathi; KPIs shown and rejected) must be a recorded fact, a parameter of a recorded reason, a literal of the formula, or a value from the owner's own rows.

| system | cards (KPI x language) | numbers checked | numbers nothing accounts for | cards with every number accounted for |
|---|---|---|---|---|
| full | 1026 | 6189 | 0 | 100.0% |

## Insights on shuffled-column (null) data

A claim is a CORRELATION or TREND insight. On a shuffled copy every such claim is false by construction.

| datasets | mean relationship claims, real data | mean claims, null data | share of datasets with any false claim |
|---|---|---|---|
| 25 | 84.120 | 0.000 | 0.0% |

## Copilot grounding

Questions per system are `answered of asked`; those without a cached model reply are not run. Pooled over questions.

| system | questions answered | answers with an unsupported number | answers that are correct | answers stating a number |
|---|---|---|---|---|
| powerpilot_rules | 165 of 165 | 0.0% | 12.1% | 100.0% |
| powerpilot_llm | 0 of 165 | n/a | n/a | n/a |
| powerpilot_llm_no_verifier | 0 of 165 | n/a | n/a | n/a |
| raw_llm | 0 of 165 | n/a | n/a | n/a |

## Reverse-engineering legacy reports

Pooled over cells. A planted mistake is detected when its cell is reported NOT_REPRODUCIBLE.

| system | reports | correct cells reproduced with the right formula | reproduced (any formula) | planted-mistake precision | planted-mistake recall | hints naming the right problem |
|---|---|---|---|---|---|---|
| full | 24 | 87.1% | 89.7% | 95.2% | 96.8% | 93.3% |
| no_reverse_consistency | 24 | 76.1% | 78.7% | 95.2% | 96.8% | 93.3% |
| no_reverse_gate | 24 | 87.1% | 89.7% | 95.2% | 96.8% | 93.3% |

## Wall-clock seconds

| system | runs | mean | median | max |
|---|---|---|---|---|
| pipeline:full | 25 | 3.51 | 2.02 | 17.09 |
| pipeline:no_kpi_verifier | 25 | 3.42 | 1.86 | 16.63 |
| pipeline:no_sensibility_gate | 25 | 2.05 | 0.77 | 16.40 |
| reverse:full | 24 | 0.37 | 0.17 | 2.45 |
| reverse:no_reverse_consistency | 24 | 0.40 | 0.17 | 2.70 |
| reverse:no_reverse_gate | 24 | 0.33 | 0.14 | 2.26 |
