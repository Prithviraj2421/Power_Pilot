// Screenshots of every screen at 375 and 1440 px, dark and light, into docs/screenshots/. Usage (from frontend/):
//   backend:  cd backend && POWERPILOT_DATA_DIR=../private/demo_data .venv/Scripts/python.exe -m uvicorn app.main:app --port 8000
//   frontend: npm run dev                                   (the dev server talks to the backend on :8000)
//   then:     node e2e/screenshots.mjs [baseUrl]      (SHOT_SIZES=768,1024 for tablet widths, SHOT_REDUCED=1 for prefers-reduced-motion)
// Drives the installed Chrome with Playwright. It needs the demo files in private/demo_files (a shop CSV and a legacy report); a shot that cannot be taken
// is skipped and listed at the end. The Power BI window is shot against fixture responses, because no Power BI Desktop is attached: those images show the
// layout, not a real model.
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const base = process.argv[2] ?? 'http://localhost:3000';
const out = join(root, 'docs', 'screenshots');
const demo = join(root, 'private', 'demo_files');
mkdirSync(out, { recursive: true });

const chromePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].filter(Boolean).find((p) => existsSync(p));
if (!chromePath) throw new Error('No Chrome found: set CHROME_PATH.');

const csv = join(demo, '2_superstore_retail.csv');
const legacy = existsSync(demo) ? readdirSync(demo).map((f) => join(demo, f)).find((f) => f.endsWith('.xlsx')) : undefined;
const skipped = [];
const overflow = [];
const consoleErrors = new Set();

/** Collects what a person would not want to see: an error in the console, or a page that scrolls sideways. */
function watch(page, label) {
  page.on('pageerror', (error) => consoleErrors.add(`${label}: ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && consoleErrors.add(`${label}: ${message.text().slice(0, 160)}`));
}

// SHOT_SIZES=768,1024 takes those widths instead of the default 375 and 1440 (heights: 1024 / 768 for tablets). SHOT_REDUCED=1 emulates
// prefers-reduced-motion and adds "-reduced" to the file names, so the default shots are never overwritten.
const allViewports = { '375': { width: 375, height: 812 }, '768': { width: 768, height: 1024 }, '1024': { width: 1024, height: 768 }, '1440': { width: 1440, height: 900 } };
const wanted = (process.env.SHOT_SIZES ?? '375,1440').split(',').map((s) => s.trim());
const viewports = Object.fromEntries(wanted.map((size) => [size, allViewports[size]]));
const reduced = process.env.SHOT_REDUCED === '1';
const reducedMotion = reduced ? 'reduce' : 'no-preference';
const themes = ['dark', 'light'];

// Fixtures for the Power BI window.
const liveStatus = { connected: true, error: null, max_rows: 500000, tables: [{ name: 'Sales Data', columns: 11, rows: 61000, will_be_sampled: false }, { name: 'Customers', columns: 4, rows: 120, will_be_sampled: false }] };
const liveKpi = (id, name, value, kind) => ({ id: `ds1:${id}`, name, formula: `SUM('Sales Data'[Amount])`, computed_value: value, value_kind: kind, verified: true, baseline: 'Latest month vs the month before: +20.0%', note: 'computed on 61 rows', name_taken: false, added_by_powerpilot: false });
const liveAnalysis = { max_rows: 500000, skipped: [], tables: [{ table: 'Sales Data', dataset_id: 'ds1', rows_read: 61000, rows_total: 61000, sampled: false, can_write: true, domain: 'retail', currency: null, rejected: [], kpis: [liveKpi('total-sales', 'Total Sales Revenue', 2261537, 'money'), liveKpi('units', 'Total Units Sold', 11166, 'count')] }] };

const browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });

async function shot(page, name, tag, fn) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await fn();
      await page.waitForTimeout(1800); // count-ups and entrances settle
      await page.screenshot({ path: join(out, `${name}-${tag}.png`), fullPage: false });
      if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) overflow.push(`${name} ${tag}`);
      return;
    } catch (error) {
      if (attempt === 2) skipped.push(`${name} ${tag}: ${String(error.message).split('\n')[0]}`);
    }
  }
}

for (const theme of themes) {
  for (const [size, viewport] of Object.entries(viewports)) {
    const tag = `${size}-${theme}${reduced ? "-reduced" : ""}`;
    const context = await browser.newContext({ viewport, colorScheme: theme, reducedMotion, deviceScaleFactor: 1 });
    await context.addInitScript((t) => {
      try {
        localStorage.setItem('powerpilot.theme', t);
      } catch {
        /* ignore */
      }
    }, theme);
    const page = await context.newPage();
    watch(page, tag);

    // landing: the 3D scene waits for the first interaction, so touch the page
    await shot(page, 'landing', tag, async () => {
      await page.goto(base + '/', { waitUntil: 'load' });
      await page.mouse.move(viewport.width / 2, viewport.height / 2);
      await page.waitForTimeout(4000);
    });

    // theatre: slow the stream so a run can be caught half way
    await shot(page, 'theatre', tag, async () => {
      await page.goto(base + '/', { waitUntil: 'load' });
      await page.evaluate(() => {
        const real = window.fetch.bind(window);
        window.fetch = async (url, init) => {
          const res = await real(url, init);
          if (!String(url).includes('/datasets/stream')) return res;
          const reader = res.body.getReader();
          const body = new ReadableStream({
            async pull(controller) {
              const { done, value } = await reader.read();
              if (done) return controller.close();
              await new Promise((r) => setTimeout(r, 700));
              controller.enqueue(value);
            },
          });
          return new Response(body, { status: res.status, headers: res.headers });
        };
      });
      // identical content is recognised and not re-analysed (no stages to show), so every run uploads a file that differs from every earlier one
      const text = (await import('node:fs')).readFileSync(csv, 'utf-8') + '\n' + ' '.repeat(1 + Math.floor(Math.random() * 50000));
      await page.setInputFiles('input[type=file]', { name: `superstore_${Date.now()}.csv`, mimeType: 'text/csv', buffer: Buffer.from(text) });
      await page.waitForSelector('[data-testid=pipeline-stepper] li[data-status=done]', { timeout: 20000 });
      await page.waitForTimeout(1500);
    });

    // workspace, explain card, galaxy, proof wall
    await shot(page, 'workspace', tag, async () => {
      await page.waitForURL('**/workspace', { timeout: 30000 });
      await page.waitForSelector('[data-testid=overview]', { timeout: 20000 });
    });
    await shot(page, 'explain', tag, async () => {
      await page.getByRole('button', { name: 'How was this worked out?' }).first().click();
      await page.waitForSelector('[data-testid=explain-value]', { timeout: 15000 });
    });
    await page.keyboard.press('Escape');
    await shot(page, 'galaxy', tag, async () => {
      await page.getByRole('tab', { name: /Entity & Relationships/ }).click();
      await page.waitForSelector('[data-testid=galaxy]', { timeout: 15000 });
      await page.locator('[data-testid=galaxy]').scrollIntoViewIfNeeded();
      await page.mouse.move(viewport.width / 2, viewport.height / 2);
      await page.waitForTimeout(4000);
    });
    await shot(page, 'proof-wall', tag, async () => {
      if (!legacy) throw new Error('no legacy report in private/demo_files');
      await page.getByRole('tab', { name: /Prove-It Migration/ }).click();
      await page.setInputFiles('input[aria-label="Legacy report file"]', legacy);
      await page.getByRole('button', { name: 'Find the formulas' }).click();
      await page.waitForSelector('[data-testid=reverse-results]', { timeout: 120000 });
      // with reduced motion the wall is replaced by the report table, so that is what is shot
      await page.locator(reduced ? '[data-testid=reverse-results]' : '[data-testid=proof-wall]').scrollIntoViewIfNeeded();
      await page.waitForTimeout(2500);
    });
    await context.close();

    // the Power BI window, against fixtures
    const live = await browser.newContext({ viewport, colorScheme: theme, reducedMotion });
    await live.addInitScript((t) => localStorage.setItem('powerpilot.theme', t), theme);
    await live.route('**/api/v1/powerbi-live/status', (route) => route.fulfill({ json: liveStatus }));
    await live.route('**/api/v1/powerbi-live/analyze', (route) => route.fulfill({ json: liveAnalysis }));
    const livePage = await live.newPage();
    watch(livePage, `live ${tag}`);
    await shot(livePage, 'live', tag, async () => {
      await livePage.goto(base + '/live?server=localhost%3A51234&db=abc#token=fixture', { waitUntil: 'load' });
      await livePage.getByRole('button', { name: /Analyze selected/ }).waitFor({ timeout: 15000 });
      await livePage.getByLabel('Analyze Sales Data').check();
      await livePage.getByRole('button', { name: /Analyze selected/ }).click();
      await livePage.waitForSelector('[data-testid="analysis-Sales Data"]', { timeout: 15000 });
    });
    await live.close();
  }
}

await browser.close();
console.log(`screenshots written to ${out}`);
const list = (title, items) => [title, ...items.map((s) => '  ' + s)].join(String.fromCharCode(10));
console.log(overflow.length ? list('scrolls sideways:', overflow) : 'no screen scrolls sideways');
console.log(consoleErrors.size ? list('console errors:', [...consoleErrors]) : 'no console errors');
if (skipped.length) console.log('skipped:\n' + skipped.map((s) => '  ' + s).join('\n'));
