// Lighthouse performance for the production build. Usage (from frontend/):
//   npm run build && npx vite preview --port 4173 --strictPort      (in another terminal)
//   node e2e/lighthouse.mjs [baseUrl]
// Uses the Chrome that is installed (CHROME_PATH, or the usual Windows / macOS / Linux locations). Default Lighthouse settings: mobile emulation,
// slow 4G, 4x CPU slowdown. The landing page is measured as it loads and is left alone (no scrolling or clicking), so the 3D scene, which waits for the
// first interaction or a few idle seconds, is not part of that run; "landing + 3D" (?scene=now) loads the scene at once and is measured too, for information.
// Each page is run three times and the median score is reported (single runs vary by several points).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const lighthouse = (await import('lighthouse')).default;
const chromeLauncher = require('chrome-launcher');

const here = dirname(fileURLToPath(import.meta.url));
const base = process.argv[2] ?? 'http://localhost:4173';
const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].filter(Boolean);
const chromePath = candidates.find((p) => existsSync(p));
if (!chromePath) throw new Error('No Chrome found: set CHROME_PATH.');

const pages = [
  { name: 'landing', url: `${base}/`, target: 80 },
  { name: 'landing + 3D', url: `${base}/?scene=now`, target: null },
  // The Power BI window opened with a token but without a model behind it: this measures the page shell, which is what has to be fast.
  { name: 'live', url: `${base}/live?server=localhost%3A8000&db=lighthouse#token=lighthouse`, target: 90 },
];

const RUNS = 3;
const median = (values) => [...values].sort((x, y) => x - y)[Math.floor(values.length / 2)];

async function once(url) {
  const chrome = await chromeLauncher.launch({ chromePath, chromeFlags: ['--headless=new', '--no-sandbox'] });
  try {
    const { lhr } = await lighthouse(url, { port: chrome.port, onlyCategories: ['performance'], output: 'json', logLevel: 'error' });
    const audit = (id) => lhr.audits[id];
    const scripts = (audit('network-requests').details?.items ?? []).filter((r) => r.resourceType === 'Script');
    return {
      score: Math.round(lhr.categories.performance.score * 100),
      fcp: audit('first-contentful-paint').displayValue,
      lcp: audit('largest-contentful-paint').displayValue,
      tbt: audit('total-blocking-time').displayValue,
      cls: audit('cumulative-layout-shift').displayValue,
      scriptKB: Math.round(scripts.reduce((sum, r) => sum + r.transferSize, 0) / 1024),
      lighthouse: lhr.lighthouseVersion,
    };
  } finally {
    await chrome.kill();
  }
}

const results = [];
for (const page of pages) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(await once(page.url));
  const mid = runs.find((r) => r.score === median(runs.map((x) => x.score)));
  results.push({ page: page.name, score: mid.score, runs: runs.map((r) => r.score).join(' / '), target: page.target ?? '-', fcp: mid.fcp, lcp: mid.lcp, tbt: mid.tbt, cls: mid.cls, scriptKB: mid.scriptKB, lighthouse: mid.lighthouse });
}

console.table(results);
const out = join(here, '..', '..', 'docs', 'screenshots');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'lighthouse.json'), JSON.stringify(results, null, 2) + '\n');
