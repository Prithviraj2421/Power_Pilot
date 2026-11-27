# PowerPilot

Give it a CSV or Excel file. It builds a Power BI model (`.bim`, `.dax`, `.m`), ranked KPIs, insights and recommended actions, and a copilot that answers
from the analysis. **No KPI is shown or exported unless PowerPilot has recomputed it on your data and the numbers agree.**

Backend: Python 3.12 / FastAPI / pandas. Frontend: React 19 / TypeScript / Vite. The rules the code is held to are in [CLAUDE.md](CLAUDE.md).

> **Review before any push.** Everything between the two `UNPUSHED` markers below describes work that is only in local commits and is not on
> GitHub yet. Delete that section (or the whole feature text) if it should stay private.

## What it does

1. **Cleans and reads the file**: data quality assessment, then cleaning; the physical type of every column; the meaning of each column (revenue,
   customer, date, ...) from its name; the business domain (retail, finance, HR, healthcare, marketing, logistics, or `unknown`).
2. **Proposes KPIs as expressions, not strings.** A KPI is an expression in a small intermediate form, compiled to DAX *and* to pandas. It is shown only
   after `verify()` recomputes it from the data and both agree. KPIs that fail go to `rejected_kpis` with a reason.
3. **Finds what is worth saying**: trends, correlations, outliers, business-rule anomalies. A correlation or trend is an insight only if it survives
   Benjamini-Hochberg correction across *all* tests run on the dataset and clears an effect-size floor.
4. **Exports** `.bim` (Tabular Model), `.dax` (measures), `.m` (Power Query), plus xlsx, pdf, docx and html reports.
5. **Answers questions** in a copilot that works from a fact sheet: every number in an answer must carry the id of a fact and match its value, unit and
   meaning, or the answer falls back to the rules-based copilot.

## The pipeline

`PowerPilotIntelligencePipeline.execute()` runs 11 engines and then assembles the result (the code's docstring says "12 stages"; the 12th is the assembly):

| # | Stage | Output |
|---|---|---|
| 1 | Data quality (DQPE) | quality assessment, cleaned frame |
| 2 | Schema analyzer | physical type per column |
| 3 | Entity detector | semantic type per column (from the column name) |
| 4 | Domain classifier | domain, or `unknown` below a confidence threshold |
| 5 | KPI engine | verified KPIs (DAX + pandas), rejected KPIs |
| 6 | Business profiler | measures, dimensions, briefing |
| 7 | Data intelligence | trends, correlations, outliers, anomalies |
| 8 | Insight engine | ranked insights, executive summary |
| 9 | Relationship engine | keys, hierarchies, semantic links |
| 10 | Dashboard engine | tabs and widgets |
| 11 | Decision engine | recommended actions |

Each engine is a small facade over plugins listed in a registry tuple; adding a plugin is one new file and one tuple entry.

## Prove-It Migration

Point it at a legacy report (`.xlsx`, `.csv`, or a PDF with tables) and the table behind it. For every number in the report it searches for a formula
that reproduces it, **recomputes the formula with `verify()`**, and marks cells it cannot reproduce. The search only proposes; `verify()` proves.
Proven cells become measures. See [docs/prove-it-migration.md](docs/prove-it-migration.md).

## Power BI Desktop External Tool

PowerPilot can run from the External Tools ribbon: it reads the open model, analyses its tables, checks each KPI against Power BI's own DAX engine, and
adds only the measures where the engine returns the same value. Writing into a model is add-only, token-guarded, and takes KPI ids, never client DAX.
Setup, settings, the manual test checklist and troubleshooting: [docs/powerbi-external-tool.md](docs/powerbi-external-tool.md).
**Status:** the live mode is tested in CI against a fake connector; the manual checklist on a real Power BI Desktop has not been completed (an earlier launch
and one analysis on a real Desktop are in the local logs, and nothing else is claimed).

<!-- UNPUSHED: start of the section that describes work only in local commits. Review before any push. -->

## Newer work (local commits, not on GitHub yet)

- **Is it the right thing to calculate?** A second gate after correctness classifies every numeric column (additive, non-additive, semi-additive,
  identifier) and refuses to SUM a price, rate, score or id (proposing the average), and takes the last value of a level over time (a stock, a balance).
  Each KPI carries a trace recorded while the engine works, and an **explanation card** is rendered from that trace only, in English, Hindi and Marathi.
  See [docs/kpi-trust.md](docs/kpi-trust.md). *(The Hindi and Marathi text has not had a native-speaker review.)*
- **Ask instead of guessing.** Entity and domain detection keep their top two readings and flag the unsure ones; up to five confirmation questions are
  asked, and the answers are stored and re-applied on re-analysis.
- **Decisions computed from the data.** Recommended actions state only numbers computed from your data (month-on-month movement, concentration of the
  top 20%, insights that survived the correction). No return, probability, confidence or forecast is ever stated.
- **Domain scoring** that weighs how specific a word or entity type is to a domain; a plugin that stands behind too few KPIs is topped up with generic
  per-column KPIs.
- **A real dashboard.** The second page of the workspace: key numbers with their change and monthly shape, what stands out, and charts chosen from the data, all of it
  recomputed on the rows that pass working filters (a date range, up to five columns, click a bar to filter). A chart that cannot be drawn honestly is left out with the
  reason. See [docs/dashboard.md](docs/dashboard.md). The Overview page also offers the table behind the numbers (your data as read) and the cleaned one as CSV downloads.
- **Live progress** of the 11 stages streamed to the browser, and a frontend redesign (dark and light themes, a 3D pipeline view, a proof wall, a data
  galaxy, a compact Power BI window).

<!-- UNPUSHED: end -->

## Quick start

```bash
# backend
cd backend
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt        # on macOS/Linux: .venv/bin/python
.venv/Scripts/python.exe -m uvicorn app.main:app --port 8000        # API docs at http://localhost:8000/docs

# frontend (another terminal)
cd frontend
npm install
npm run dev                                                          # http://localhost:3000, proxies /api to :8000
```

Upload with `POST /api/v1/datasets`, then address everything by dataset id. Datasets live in `backend/data/` (a SQLite registry plus the CSVs); do not
delete that folder, it is the source of truth.

### Tests

```bash
cd backend && .venv/Scripts/python.exe -m pytest                       # pytest.ini sets pythonpath and testpaths
cd frontend && npm run test                                            # also: npm run lint, npm run build (runs tsc -b)
cd frontend && npx tsc -b --noEmit                                     # not plain `tsc --noEmit`: the root tsconfig has files: []
```

Last full run (2026-11-22): backend **1797 passed, 1 skipped** (a POSIX-only test); frontend **421 passed** plus 4 expected failures that document a known
contrast gap; `tsc`, `oxlint --deny-warnings` and `npm audit` clean. CI (`.github/workflows/ci.yml`) runs the backend on Python 3.12 and 3.13, the frontend,
and `npm audit` at high severity.

### Docker

```bash
docker compose up --build        # then open http://localhost:8080
```

The compose file runs the API and the web app behind nginx; datasets persist in a volume. An Anthropic API key is optional (`POWERPILOT_ANTHROPIC_API_KEY`):
without it the copilot answers from the deterministic engine. See `backend/.env.example` for every setting.

## Benchmark

`python -m eval.run` (from `backend/`) runs 25 datasets (20 public UCI datasets, four synthetic samples, one Superstore-shaped fixture) and writes one CSV per
metric plus [backend/eval/results/summary.md](backend/eval/results/summary.md). Setup, labels and limits are in [backend/eval/README.md](backend/eval/README.md).
From the committed run (rates are means of per-dataset rates unless stated):

| | |
|---|---|
| Column meaning, accuracy (`unknown` counts as a class) | 86.6% |
| Domain accuracy (an honest `unknown` counts as wrong when the label is a domain) | 36.0% |
| KPI validity and value accuracy, checked by an independent DAX evaluator | 100.0% / 100.0% |
| Hand-computed KPIs recovered | 43.5% |
| Nonsense measures (SUM of a price, rate or id) among emitted KPIs, pooled | 16.3% with the sensibility gate, 57.3% without |
| Reverse-engineering: correct cells reproduced; planted mistakes found (precision / recall) | 87.1%; 95.2% / 96.8% |

**Read these with the limits in mind.** The labels were written by one annotator, the AI assistant that built the harness, before the pipeline was run; they
are not a consensus. The rates for the additivity classifier were tuned on this labelled set and are optimistic for other data. Several of the UCI datasets
are not business tables, so a large share of "domain" misses are PowerPilot declining to guess. No language-model baseline has been run (no API key was
available), so those rows say "not run". Two verification gates change nothing on these 25 datasets; `summary.md` shows that on purpose, and adds small
adversarial tables and a *simulated* engine check where they do matter.

## Screenshots

Landing, pipeline view, workspace, KPI explanation, data galaxy, proof wall and the Power BI window, at 375, 768, 1024 and 1440 px in both themes, plus
reduced-motion variants, are in [docs/screenshots/](docs/screenshots/) (for example `workspace-1440-dark.png`, `galaxy-1440-light.png`). The Power BI window
shots use fixture responses, not a real model. Lighthouse (production build, mobile profile, median of three): landing 88, `/live` 93
([docs/screenshots/lighthouse.json](docs/screenshots/lighthouse.json); a later rerun gave 86-87 and 91-92, within the run-to-run spread). The pre-delivery
checklist and what it did not measure: [design-system/powerpilot/CHECKLIST.md](design-system/powerpilot/CHECKLIST.md).

## Known limits

- One table at a time: no multi-table KPIs, and no DirectQuery, composite or row-level-security models in the External Tool. Scanned PDFs are not read.
- Totals, charts and decision figures are computed on the *analysed* table: your data as read (numbers, dates and categories parsed), with nothing filled in and
  no row dropped, so they trace to your own values. Cells that cannot be read as numbers are left blank and reported. Statistics (correlations, trends) use a cleaned
  copy that fills blanks and removes duplicates. In a simulated-engine check, 1 of 332 KPIs differs when the engine sees the file as uploaded.
- The domain classifier says `unknown` rather than guess; on non-business data that is most of the time.
- The 3D scenes were measured for frame rate on one integrated GPU only. Text-field borders are below the 3:1 non-text contrast guideline (recorded in the
  checklist, not fixed).
- The Power BI live mode has not been run through its full manual checklist on a real Power BI Desktop.

## License

No license has been chosen yet and the repository has no `LICENSE` file, so all rights are reserved by default.
