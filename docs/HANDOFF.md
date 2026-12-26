# PowerPilot: project handoff

Written 2026-12-26 for a new person, or an AI assistant, picking up the project. Read this first, then [CLAUDE.md](../CLAUDE.md) (architecture and the 16 rules the code
is held to). The last code feature dates from 2026-11-27.

## 1. In one paragraph

Give PowerPilot a CSV or Excel file. It works out what the columns mean, proposes KPIs, **recomputes each one on your data before showing it**, and produces a Power BI
model (`.bim`, `.dax`, `.m`), insights, recommended actions, an interactive dashboard and a copilot that answers from the analysis. The promise is "every number, proven":
no invented benchmarks, forecasts, scores or placeholder charts.

- Backend: Python 3.12, FastAPI, pandas 3 (`backend/`)
- Frontend: React 19, TypeScript, Vite, Tailwind, Zustand, recharts, three.js (`frontend/`)
- Storage: SQLite registry plus CSV files in `backend/data/` (not in Git; never delete it)

## 2. Run it

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
```

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:3000. The backend can take up to a minute to start.

## 3. Test it

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest
```

```powershell
cd frontend
npm run test
npm run lint
npm run build
npm audit
```

Last full local run (2026-12-26): backend 1879 passed, 1 skipped (a POSIX-only test); frontend 493 passed plus 4 expected failures (a known contrast gap, below);
lint, build and `npm audit` clean.

## 4. What has been built, in order

1. **Foundations:** dataset registry, ingestion, CI, Docker, removal of made-up numbers.
2. **Verified KPIs:** a KPI is an expression compiled to both DAX and pandas, shown only if `verify()` recomputes it.
3. **Power BI Desktop External Tool:** reads the open model and writes only measures that Power BI's own engine agrees with ([guide](powerbi-external-tool.md)).
4. **Prove-It Migration:** finds the formula behind each number in an old report and flags the ones it cannot reproduce ([guide](prove-it-migration.md)).
5. **Honest statistics:** correlations and trends are reported only if they survive a multiple-testing correction; unsure column readings are asked, not guessed.
6. **Trust layer:** never sums a price, rate or ID; every KPI has a "how was this worked out?" card in English, Hindi and Marathi.
7. **Frontend redesign:** design system, light and dark themes, live pipeline view, proof wall, data galaxy.
8. **Numbers on your own values:** totals, KPIs, charts and exports use the file as read (nothing filled in, no row dropped). Cleaning is only used for statistics.
9. **Real-file fixes:** correct patient count on a hospital file; a duration is no longer read as a date.
10. **Shared-deployment safety:** optional access code and per-browser dataset separation (both off by default; [deployment guide](deployment.md)).
11. **Dashboard page and "Your data" downloads:** interactive filters, KPI tiles, charts and plain-language callouts ([guide](dashboard.md)).

## 5. Where it stands now

**Checked by hand:** the dashboard and Prove-It were tried on a Superstore sample and looked right. On a real Power BI Desktop the main path passed (open, analyze,
apply 4 of 4 measures); manual checklist steps 7 and 9 to 17 are not reported.

**Open checks**
- Units Sold and Active Customer Count show 0.0% month-on-month change on the Superstore sample. Compare the two months in Excel.
- Prove-It flagged 18 numbers on a "3 mistakes" report, probably because the report came from a different data file. Re-run with the matching file.

**Known limits**
- One table at a time; no DirectQuery, composite or row-level-security models; scanned PDFs are not read.
- Domain detection says `unknown` rather than guess (36% accuracy on the benchmark, mostly non-business datasets).
- A KPI under a dashboard filter is computed by pandas; Power BI has not checked it under that filter.
- The access code and browser id are not real user accounts.
- Text-field borders are below the 3:1 contrast guideline. Hindi and Marathi text has not had a native-speaker review.
- Benchmark labels were written by one annotator (the AI assistant that built the harness) and some rates were tuned on that set
  ([details](../backend/eval/README.md)). There is no held-out set and no language-model baseline.

## 6. Next steps

1. Finish manual testing and fix what it finds, each fix with a regression test.
2. Deploy for a few test users (frontend on Vercel, backend on a Docker host with a persistent disk).
3. Improve from their feedback: real accounts, upload rate limit, more domain coverage, multi-table support.
4. Later: run the language-model evaluation (needs an API key), build a held-out benchmark, choose a license.

No license has been chosen, so all rights are reserved by default.

## 7. Working with an AI assistant on this project

**An assistant that can open this repository** (Claude Code, Cursor and similar): say *"Read CLAUDE.md and docs/HANDOFF.md, then tell me what you understood in 10 lines."*

**A chat assistant that cannot:** attach this file and `CLAUDE.md`, then paste:

```text
You are helping me with PowerPilot. Read the two attached files first: HANDOFF.md (what it is and where it stands) and CLAUDE.md (architecture and rules).
Follow the rules in CLAUDE.md. Do not assume what code you have not seen: ask me for the file.
Explain in simple language, and plan before you change anything.
My question today is: <write it here>
```

Add the specific source files your question is about. For a bug, give the page, the data file, the steps, what you expected (checked in Excel) and what you saw.

**Never share:** API keys, access codes, passwords, `backend/.env`, `backend/data/`, or real customer files.
