# PowerPilot

CSV in, out comes a verified Power BI model (`.bim` / `.dax` / `.m`), executive insights, and a grounded copilot.
Backend: Python 3.12 / FastAPI / pandas. Frontend: React 19 / TypeScript / Vite. Repo: Prithviraj2421/Power_Pilot.

## Pipeline
`backend/app/pipeline/intelligence_pipeline.py` -> `PowerPilotIntelligencePipeline.execute()` runs 11 engines, then
assembles the result (the docstring says "12 stages"; the 12th is the assembly). Stages 2-4 and 6-10 (types, meaning, domain, statistics, insights, relationships, dashboard) see the cleaned frame. Every shown number (KPIs, decision evidence, chart series, the Power BI export) is computed on the ANALYSED frame instead: the data as read (numbers, dates, categories parsed), with nothing filled in and no row dropped, so a total is a computation on the person's own values (rule 2). Cells that could not be read are left blank and reported (`LEFT_BLANK_UNREADABLE`).
1. DQPE: assess quality, then prepare (`app/data_quality/`): `prepare_with_analysed` returns `(analysed, cleaned, report)`. `analysed` = parse only; `cleaned` also fills blanks (median/mode) and removes duplicate rows
2. SchemaAnalyzer: physical type per column
3. EntityDetector: semantic types (revenue, customer, date...) written onto each column profile
4. DomainClassifier: retail/finance/hr/healthcare/marketing/logistics, else `unknown` below `min_domain_confidence`. Each plugin only declares
   its entity types and words; scoring is shared (`domain/scoring.py`): a noisy-or of domain WORDS in column names (shared words count half)
   and entity types weighted by how specific they are (a date or id is in every domain, so it is worth little)
5. KPIEngine: IR -> DAX + pandas, verified against the data; unverified KPIs go to `rejected_kpis` (runs before 6 so
   everything downstream only ever sees verified KPIs). A domain plugin that stands behind fewer than `min_domain_kpis` is topped up with
   generic per-column KPIs (`generic=True`, listed after its own, at most `max_generic_kpis`)
6. BusinessProfiler: measure/dimension taxonomy and briefing (its KPI lists are replaced by the verified ones)
7. DataIntelligenceEngine: trends, correlations, outliers, business-rule anomalies
8. InsightEngine: ranked insights and executive summary
9. RelationshipEngine: keys, hierarchies, semantic links
10. DashboardEngine: tabs and widgets
11. DecisionEngine: recommended actions, each computed from the data (`decision/evidence.py`: month-on-month KPI movement, concentration of the top 20%, insights
    that survived the correction); no return, probability, confidence or forecast is ever stated
12. Assemble `MasterIntelligenceResult` (plus the cleaned DataFrame, used by exports)

## Engine pattern (`backend/app/intelligence/`)
- Each engine is a facade `<name>_engine.py` + an ABC `<area>/base_*.py` + small plugins + a tuple registry.
- The registry is `*_REGISTRY` in the plugin package `__init__.py` (e.g. `KPI_RECOMMENDATION_REGISTRY`). Adding a plugin
  means one new file and one tuple entry; the facade instantiates from the registry, so nothing else is wired.
- KPI, dashboard and decision engines pick a plugin by `target_domain`, use a `Fallback*` plugin for `unknown`, and fall
  back again when the domain plugin yields nothing. Entity, insight, data-intelligence and relationship engines run
  every registered plugin.
- Column resolution is shared: `intelligence/kpi/column_resolver.py`, `intelligence/dashboard/builder.py`.
- KPIs: plugins return `KPICandidate`s holding an IR expression (`kpi/ir.py`), never a formula string. `kpi_engine.py`
  compiles it with `kpi/compilers/` (DAX and pandas, which must agree), `kpi/verification.py` gates it, and
  `kpi/baseline.py` derives the benchmark from the data. Optional DAX-engine check: `POWERPILOT_DAX_ENGINE_CHECK`.

## Other layers
- `datasets/`: SQLite + CSV store in `backend/data/` is the source of truth; the result cache is performance only.
  Upload with `POST /api/v1/datasets`, then address everything by dataset id.
  For a deployment other people reach (`core/access.py`, all off by default): `POWERPILOT_ACCESS_CODE` puts a shared code in front of `/api`; `POWERPILOT_REQUIRE_OWNER` keeps each
  browser's datasets apart (an owner id in `X-PowerPilot-Owner`, an `owner` column, 404 for anyone else's dataset). Every route that touches a dataset must depend on
  `datasets/scoped.owner_scoped_service` (a test sweeps the route table); never use `get_dataset_service` in a route. Frontend: `services/session.ts` + `features/access/AccessGate.tsx`.
- `powerbi_live/` + `routes/powerbi_live_route.py` + `tools/powerbi-external-tool/`: PowerPilot as a Power BI Desktop External
  Tool (see `docs/powerbi-external-tool.md`). `ModelConnector` is the seam: `TomAdomdConnector` (pythonnet, Desktop's own DLLs,
  Windows only, imported lazily) in production, `tests/powerbi_live/fake_connector.py` in CI. KPIs there are verified on the model's
  raw rows and written back only if Power BI's engine returns the same value.
- `reverse/` + `routes/reverse_route.py` (+ live endpoints in `powerbi_live_route.py`): Prove-It Migration, reverse-engineering a
  legacy xlsx/csv/pdf report into proven formulas (see `docs/prove-it-migration.md`). The search only *proposes*; `verify()` proves.
  Hints (`diagnostics.py`) never become matches. Proven cells become measures via `migration.py`, written by the same engine-checked
  `LiveModelService` writer as KPIs. The IR has date-part filters (`DatePart`) and `Measure.filters` (a tuple).
- `intelligence/ambiguity.py` + `overrides.py`: entity detection keeps the top-2 readings per column and flags the unsure ones (best < 0.6 or runner-up
  within 0.15, floor 0.25); the domain classifier does the same. The pipeline emits at most 5 `confirmation_questions`;
  `POST /api/v1/datasets/{id}/confirm` stores answers in the registry (`overrides_json`), invalidates the cache and re-runs from Stage 3.
  `python -m scripts.calibration` reports accuracy/ECE and writes a reliability diagram (`eval/results/calibration/`).
- `intelligence/kpi/{additivity,sensibility,usefulness,trace,reasons}.py` + `intelligence/explain/` + `routes/kpi_explain_route.py`: is it the RIGHT thing to
  calculate, and can a shopkeeper check it? Every numeric column is classified once (additive / non-additive / semi-additive / identifier, with evidence,
  stamped on `ColumnProfile.additivity`). `verify(..., additivity=)` runs a second gate after correctness (SUM of a price or id refused with the average
  proposed; a stock over time rewritten to `Measure.last_by` = LASTNONBLANK); `KPIEngine` scores usefulness and ranks by it. Each KPI carries a `KPITrace`
  recorded while the engine works (resolver decisions, gates, rows used/skipped); `explain/card.py` renders the card from it only, in en/hi/mr via
  structured reasons (`reasons.py`). `GET|POST /datasets/{id}/kpis/{kpi_id}/explain|rows|spot-check|fix`; fixes and answers live in the registry
  (`feedback_json`) and are re-applied on re-analysis, so the Power BI apply flow picks a fixed KPI up by id unchanged.
- `frontend/`: design tokens in `src/theme/tokens.css` (dark default, `[data-theme='light']`; reasoning in `design-system/powerpilot/MASTER.md`; contrast is a test).
  Every structured number goes through `components/ui/VerifiedNumber.tsx` (status glyph + provenance from the recorded trace; unit from the server's `value_kind`,
  currency from `dataset_profile.metadata.currency`, never assumed). The landing's numbers and stage names are generated into `src/data/siteStats.json` by
  `backend/scripts/export_site_stats.py` (a test fails if it is edited or stale). 3D lives only in `src/three/`, lazy, behind `qualityTier()`; dashboard charts draw
  no values until the backend computes a series (they used to draw invented ones).
  Live progress: `execute(on_stage=...)` emits `StageEvent`s (`pipeline/stage_events.py`: summaries and facts computed from each stage's own output) and
  `POST /datasets/stream` / `POST /datasets/{id}/confirm/stream` stream them as SSE (the stream is the response; `datasets/streaming.py`); the confirm re-run keeps
  Stage 1 (`reuse_cleaning`). The pipeline view, the confirm step and the upload hook read them with `services/analysisStream.ts` + `hooks/usePipelineStream.ts`.
  Chart values come from `GET /datasets/{id}/widgets/{widget_id}/series` (`intelligence/dashboard/series.py`: sum / average / latest value / distinct count by additivity).
  The KPI explanation is one slide-over (`useExplainStore` + `ExplainSlideOver`) opened from KPI cards and overview tiles.
  The Prove-It results are a Proof Wall (`three/ProofWall`, tiles from `report.layout`) with the report table as the 2D view; the relationships tab has a Data Galaxy
  (`three/DataGalaxy`, built by `features/relationships/galaxyData.ts` from relationships and FDR-surviving correlations only). `/live` is compact, opens Prove-It on the
  table and loads the explanation lazily. `e2e/screenshots.mjs` and `e2e/lighthouse.mjs` (Playwright and Lighthouse on the installed Chrome) produce `docs/screenshots/`;
  the pre-delivery checklist and what it did not measure is `design-system/powerpilot/CHECKLIST.md`.
- `intelligence/dashboard/studio.py` + `routes/dashboard_view_route.py` + `frontend/src/features/studio/` (see `docs/dashboard.md`): the interactive Dashboard page (second item of the workspace). `POST /datasets/{id}/dashboard` takes filters
  (a date range, values of slicer columns), a measure and a breakdown and returns KPI tiles, charts and callouts, all computed on the filtered ANALYSED table; a measure is aggregated only the way its additivity class allows
  (`series.grouped_values`); a chart that cannot be drawn honestly is left out with its reason. The frontend keeps the choices in `useStudioStore` and never draws a number the server did not compute.
- `export_center/` (xlsx/pdf/docx/html), `services/powerbi_export_service.py` with `common/powerbi_names.py`
  (one table-name and DAX-escaping rule for measures, model and M script), `intelligence/llm/` (fact sheet with a
  stable id and meaning per number + citation verifier: every number the model writes must carry its fact id and match that fact's
  value, unit and meaning; the tags are stripped and returned as `citations`; any failure falls back to the rules copilot).

## Run
```
cd backend && .venv/Scripts/python.exe -m pytest                                # pytest.ini sets pythonpath/testpaths
cd backend && .venv/Scripts/python.exe -m uvicorn app.main:app --port 8000
cd frontend && npm run test      # also: npm run lint, npm run build (runs tsc -b), npm run dev (:3000, proxies /api)
cd frontend && npx tsc -b --noEmit    # not plain `tsc --noEmit`: root tsconfig has files: [], so that checks nothing
```
CI (`.github/workflows/ci.yml`): backend on Python 3.12 and 3.13, frontend, and `npm audit` at high severity.

## Rules
1. Never hardcode column names. Resolve roles through detected entities / `ColumnResolver`; if a role cannot be
   resolved, omit the KPI or widget. Never invent a column. Build KPIs as IR, never as DAX/format strings.
2. Every number shown to a user must trace to a computation on their data: no made-up benchmarks, placeholder chart
   series, or LLM-written figures. A KPI is shown or exported only if `verified`; a target is data-derived or labelled
   "Example target".
3. Keep plugins small (one concern) and register them in their package `__init__` registry.
4. Every bug fix ships a regression test, and you confirm it fails on the old code first.
5. pandas 3: string columns have dtype `str`, not `object`. Use `pd.api.types.is_string_dtype`.
6. Dates can be day-first (DD/MM/YYYY): use `common/date_parse.parse_dates_robust`, not bare `pd.to_datetime`.
7. Match keywords in column names with `common/keyword_match` (whole token), never substring `in`.
8. Never `rm -rf` anything under `backend/data/`: it is the live dataset registry.
9. Ask before pushing to GitHub.
10. Anything that writes into a user's Power BI model must be add-only, token-guarded, and take KPI ids, never client DAX.
11. A formula is only ever believed after `verify()` recomputes it; models and heuristics propose, hints explain, neither decides.
12. A correlation or trend is only an insight if it survives Benjamini-Hochberg across ALL tests run for the dataset (`intelligence/stats/significance.py`)
    and clears the effect-size floor (`insight_fdr_q`, `insight_min_effect_size` in config). Plugins return every test via `test_all`; the engine corrects once.
13. A KPI is shown or exported only if it is verified (calculated correctly) AND sensible: never SUM a per-item value (price, rate, score) or an identifier,
    and a level over time (stock, balance) takes its last value. A refusal needs a firm class (`additivity_min_confidence`); a shaky one only warns.
14. Explanations come from the recorded `KPITrace`, never from text written afterwards. A model may only rephrase a card, and every number it writes is
    re-checked against the card's facts (`explain/rephrase.py`); otherwise the plain card is returned.
15. An entity detector needs evidence in the column's NAME (whole tokens, CamelCase split via `common/keyword_match.split_camel_case`); being numeric or positive is
    never evidence. Say "unknown" instead of guessing: a wrong guess became 330 false "revenue" columns (2.7% right) and a wrong KPI or confirm question each.
16. A decision, scenario or recommendation states only numbers computed from the user's data (movement, share, arithmetic what-if); never an ROI, a probability of
    success, a confidence score or a benchmark that nothing computed. With nothing to act on it says so. Layers that run before the additivity class exists (data quality)
    recognise labels by `additivity.name_says_identifier` (whole words), never by `"id" in name`.
