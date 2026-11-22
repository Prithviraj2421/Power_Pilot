// Frame rate of the 3D scenes, in a VISIBLE (headed) Chrome with the machine's real GPU. Usage (from frontend/):
//   backend on :8000 (use a scratch POWERPILOT_DATA_DIR: this uploads a file), `npm run build && npx vite preview --port 4173 --strictPort`,
//   then: node e2e/framerate.mjs [baseUrl]
// Each scene is watched for 10 s by requestAnimationFrame timestamps (one per displayed frame): median and 5th-percentile frames per second, and the
// number of frames that took longer than 50 ms. A headed window that is covered, minimised or on another desktop is throttled by Chrome, so keep it in
// view while it runs. Results go to docs/screenshots/framerate.json together with the GPU string Chrome reports.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const base = process.argv[2] ?? 'http://localhost:4173';
const demo = join(root, 'private', 'demo_files');
const csv = join(demo, '2_superstore_retail.csv');
const legacy = existsSync(demo) ? readdirSync(demo).map((f) => join(demo, f)).find((f) => f.endsWith('.xlsx')) : undefined;
const chromePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].filter(Boolean).find((p) => existsSync(p));
if (!chromePath) throw new Error('No Chrome found: set CHROME_PATH.');

const WINDOW_MS = 10000;
const browser = await chromium.launch({ executablePath: chromePath, headless: false, args: ['--window-size=1440,960'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await context.addInitScript(() => {
  window.__frames = [];
  const loop = (t) => {
    window.__frames.push(t);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const gpu = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl');
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  return gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'no WebGL';
});

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

/** Frames per second over WINDOW_MS, from the timestamps of every frame the page was given. */
async function measure(name) {
  const start = await page.evaluate(() => window.__frames.length);
  await page.waitForTimeout(WINDOW_MS);
  const stamps = await page.evaluate((from) => window.__frames.slice(from), start);
  const dt = stamps.slice(1).map((t, i) => t - stamps[i]);
  const fps = dt.map((d) => 1000 / d).sort((a, b) => a - b);
  const result = {
    scene: name,
    frames: stamps.length,
    medianFps: +percentile(fps, 0.5).toFixed(1),
    p5Fps: +percentile(fps, 0.05).toFixed(1),
    framesOver50ms: dt.filter((d) => d > 50).length,
    seconds: +((stamps.at(-1) - stamps[0]) / 1000).toFixed(1),
  };
  console.log(JSON.stringify(result));
  return result;
}

const results = [];
const skipped = [];
async function scene(name, fn) {
  try {
    await fn();
    results.push(await measure(name));
  } catch (error) {
    skipped.push(`${name}: ${String(error.message).split('\n')[0]}`);
  }
}

// the landing scene, forced on (it normally waits for the first interaction)
await scene('landing 3D', async () => {
  await page.goto(base + '/?scene=now', { waitUntil: 'load' });
  await page.mouse.move(700, 450);
  await page.waitForTimeout(4000);
});

// the pipeline theatre: hold the run open by slowing the stream, so the scene is on screen for the whole window
await scene('pipeline theatre', async () => {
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
          await new Promise((r) => setTimeout(r, 2500));
          controller.enqueue(value);
        },
      });
      return new Response(body, { status: res.status, headers: res.headers });
    };
  });
  const text = readFileSync(csv, 'utf-8') + '\n' + ' '.repeat(1 + Math.floor(Math.random() * 50000));
  await page.setInputFiles('input[type=file]', { name: `superstore_${Date.now()}.csv`, mimeType: 'text/csv', buffer: Buffer.from(text) });
  await page.waitForSelector('[data-testid=pipeline-stepper] li[data-status=done]', { timeout: 30000 });
  await page.waitForTimeout(1500);
});

// the run finishes into the workspace
await page.waitForURL('**/workspace', { timeout: 120000 }).catch(() => {});
await page.waitForSelector('[data-testid=overview]', { timeout: 30000 }).catch(() => {});

await scene('data galaxy', async () => {
  await page.getByRole('tab', { name: /Entity & Relationships/ }).click();
  await page.waitForSelector('[data-testid=galaxy-3d]', { timeout: 15000 });
  await page.locator('[data-testid=galaxy]').scrollIntoViewIfNeeded();
  await page.mouse.move(700, 450);
  await page.waitForTimeout(4000);
});

await scene('proof wall', async () => {
  if (!legacy) throw new Error('no legacy report in private/demo_files');
  await page.getByRole('tab', { name: /Prove-It Migration/ }).click();
  await page.setInputFiles('input[aria-label="Legacy report file"]', legacy);
  await page.getByRole('button', { name: 'Find the formulas' }).click();
  await page.waitForSelector('[data-testid=proof-wall]', { timeout: 120000 });
  await page.locator('[data-testid=proof-wall]').scrollIntoViewIfNeeded();
  await page.mouse.move(700, 450);
  await page.waitForTimeout(3000);
});

await browser.close();
const out = join(root, 'docs', 'screenshots', 'framerate.json');
writeFileSync(out, JSON.stringify({ measuredWith: { gpu, chrome: chromePath, viewport: '1440x900', windowSeconds: WINDOW_MS / 1000, headed: true }, results, skipped, pageErrors: errors }, null, 2) + '\n');
console.log(`GPU: ${gpu}`);
console.log(skipped.length ? 'skipped:\n' + skipped.map((s) => '  ' + s).join('\n') : 'every scene measured');
console.log(errors.length ? 'page errors:\n' + errors.map((s) => '  ' + s).join('\n') : 'no page errors');
console.log(`written to ${out}`);
