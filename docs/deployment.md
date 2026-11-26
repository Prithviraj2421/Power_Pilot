# Deploying PowerPilot so other people can test it

**Short version:** the web app (`frontend/`) goes on Vercel. The API (`backend/`) goes on a host that runs Docker containers and has a disk that survives
restarts. The browser talks to both. Nothing here has been deployed yet; this is the plan and the checklist.

## Why not everything on Vercel

PowerPilot's backend is not a stateless function:

- It writes every upload and its metadata (a SQLite registry plus the CSV files) to disk in `POWERPILOT_DATA_DIR`, and later requests read them back.
  A Vercel Function has no storage that persists between invocations, so a dataset uploaded in one request would be gone in the next.
- Analysing a 20,000-row file takes about 20 seconds and the API starts in 30-60 seconds (pandas, scipy). It also streams progress (`/datasets/stream`).
- Vercel Python functions can now be up to [500 MB](https://vercel.com/changelog/python-vercel-functions-bundle-size-limit-increased-to-500mb) unzipped
  and run 300 s by default, so size and time are not the blocker. **Storage is.**

So: **Vercel for the frontend, a container host for the backend.** The repo already has `backend/Dockerfile` (runs as an unprivileged user, healthcheck on
`/health`, data in `/app/data`) and `docker-compose.yml` (API + nginx).

## Step 1: the backend (do this first, you need its URL)

Any host that runs a Dockerfile and offers a persistent volume works (Render, Fly.io, Railway, Azure Container Apps, a small VM). Pricing and free-tier
limits change; check the host's page. A free tier that sleeps will add the 30-60 s start-up to the first request.

1. Build from `backend/` (Dockerfile path `backend/Dockerfile`, port 8000).
2. Mount a **persistent volume at `/app/data`**. Without it every redeploy empties the registry.
3. Set these environment variables (all optional except the first two):

   | Variable | Value |
   |---|---|
   | `POWERPILOT_CORS_ALLOW_ORIGINS` | your frontend URL(s), comma separated, e.g. `https://powerpilot-demo.vercel.app` (include each preview URL you want to allow) |
   | `POWERPILOT_DATA_DIR` | `/app/data` |
   | `POWERPILOT_MAX_UPLOAD_MB` | `50` (the default) |
   | `POWERPILOT_MAX_STORED_DATASETS` | `200` (the oldest are pruned beyond this) |
   | `POWERPILOT_ACCESS_CODE` | **set this on any shared server**: a secret every request must send; testers type it once. Keep it in the host's dashboard, never in a file |
   | `POWERPILOT_REQUIRE_OWNER` | **`true` on any shared server**: each browser gets its own dataset list (see below) |
   | `POWERPILOT_MAX_DATASETS_PER_OWNER` | `20` (the default): one tester's oldest datasets go first, nobody else's |
   | `POWERPILOT_RETENTION_DAYS` | `0` keeps datasets until deleted or pruned (the default); e.g. `14` removes ones nobody opened for two weeks |
   | `POWERPILOT_ACCESS_FAILURES_PER_MINUTE` | `10` (the default): more wrong codes than this from one address and it waits a minute |
   | `POWERPILOT_ANTHROPIC_API_KEY` | only if you want the language-model copilot; store it as a secret in the host's dashboard, never in a file |

4. Check `https://<backend>/health` returns `ok` and `https://<backend>/docs` loads.

(`POWERPILOT_CORS_ALLOW_ORIGINS` as a plain value or comma list used to crash the API at start-up; that is fixed and covered by a test.)

## Step 2: the frontend on Vercel

The browser calls the API directly, which avoids proxy size and time questions for uploads and streamed progress. (A Vercel rewrite to an external
backend is possible; Vercel's [proxy timeout is 120 s](https://vercel.com/changelog/cdn-origin-timeout-increased-to-two-minutes), and I could not confirm
a request-body limit for rewrites, so direct calls are the safer default.)

1. Create the project with **Root Directory = `frontend`**. `frontend/vercel.json` already sets the Vite build, the output folder, the single-page-app
   fallback and basic security headers.
2. Set the environment variable **`VITE_API_BASE_URL=https://<your backend URL>`** for Production (and Preview). It is baked into the build, so changing it
   needs a redeploy.
3. Deploy. You do **not** need to push to GitHub: from the `frontend/` folder, `npx vercel` creates a preview and `npx vercel --prod` publishes it, using
   the files on your machine. (Connecting a Git repository is optional and only needed for automatic deploys.)
4. Add the resulting URL to the backend's `POWERPILOT_CORS_ALLOW_ORIGINS` and redeploy the backend.

## Before anyone else uses it: decisions you need to make

1. **What the access code and owner separation do, and do not, give you.** With `POWERPILOT_ACCESS_CODE` and `POWERPILOT_REQUIRE_OWNER=true` set:
   - every `/api` request needs the code (a stranger who finds the backend URL gets 401; repeated wrong guesses are slowed down), and the app asks testers for it once;
   - each browser makes a random owner id and sends it with every request; a dataset, its exports, its reports and its export history are only visible to the
     owner that uploaded it (anyone else gets 404, as if it did not exist), and the same file uploaded by two testers is two separate datasets;
   - `/health` stops reporting how many datasets the server holds.
   This is **separation for a small trusted group, not accounts**: the owner id lives in the browser (clearing site data, or a second device, means a
   different owner, so earlier datasets are no longer shown), and the code is one secret for everybody (change the variable to rotate it). Tell testers
   **not to upload sensitive data**. For the public you need real accounts, which is a separate piece of work. Leave both variables unset on your own machine.
2. **Public exposure vs your patent plan.** The running app shows the unpushed features. You have held the commits back for IP timing, so talk to your
   patent advisor before publishing a URL anyone can open. Limiting access to named people is not the same as keeping it private.
3. **Privacy.** People will upload their own business data to a server you pay for. Say what is kept and for how long (it is kept until deleted or
   pruned), and where the "Forget this data" action is.
4. **Cost and abuse.** Uploads are capped at 50 MB and each owner at 20 datasets; wrong access codes are rate-limited, but uploads are not, so a tester with the
   code can still keep the CPU busy. The limits are kept in memory, so they assume a single backend instance.
5. **Numbers are on your own values.** KPI totals, charts and decision figures are computed on the *analysed* table (your data as read: nothing filled in, no
   row dropped), and Export Center offers it as `Analysed_<file>.csv` to load into Power BI. Statistics (correlations, trends) still use a cleaned copy.

## Fixing bugs while it is live

Yes, this works, and it is routine:

- **Frontend:** `npx vercel --prod` replaces the live site in about a minute. Vercel keeps earlier deployments, so you can roll back to the previous one
  from the dashboard. Use a preview deployment (`npx vercel`) to try a fix on its own URL first.
- **Backend:** redeploy the container. Because the data is on the volume, uploaded datasets survive. Take a copy of the volume (or the
  `registry.sqlite3` and `datasets/` folder) before changes that touch the registry.
- **Order matters when the API changes shape:** deploy the backend first if the new frontend needs it; deploy the frontend first if the backend change is
  backward compatible. Avoid changing both in one step while people are using it.
- **Every fix keeps its test** (project rule 4); run `pytest` and `npm run test` before deploying.
- Tell testers when a redeploy happens: an analysis that is running when the backend restarts is lost.

## Still to do before a *wider* test

| Work | Why |
|---|---|
| Real accounts (sign-in) instead of a shared code and a browser id | the public, or anyone who must not share data |
| A rate limit on uploads | a tester with the code can keep the CPU busy |
| Datasets left from before owners existed are invisible once `POWERPILOT_REQUIRE_OWNER=true`; delete or re-upload them | they belong to nobody |

## Quick check after deploying

1. `https://<backend>/health` is `ok`.
2. Open the Vercel URL: it asks for the access code; enter it. Upload `2_superstore_retail.csv`: the pipeline view runs and the workspace shows Total Sales 275,829.
   Open the same URL in a private window with the same code: the dataset list is empty (a different owner).
3. Open the browser's network tab: requests go to the backend URL and none fail with a CORS error.
4. Redeploy the backend, reload: the dataset is still listed (the volume works).
