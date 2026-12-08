#!/usr/bin/env node
/**
 * Renders review screenshots of the built site with headless Chrome.
 * Usage: npm run build && node scripts/screenshots.mjs [outDir]
 *        ONLY=05,06 node scripts/screenshots.mjs   (only views whose name starts so)
 * Needs Playwright (global or local) and a Chrome/Chromium binary.
 */
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require(path.join(process.env.PLAYWRIGHT_PATH ?? '/usr/local/lib/node_modules', 'playwright'));
}

const outDir = path.resolve(process.argv[2] ?? 'shots');
await mkdir(outDir, { recursive: true });

// Tiny static server for dist/, on a free port.
const DIST = path.resolve('dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = path.join(DIST, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
  if (!file.startsWith(DIST)) return res.writeHead(403).end();
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, resolve));
const BASE = `http://localhost:${server.address().port}`;

/** [name, x, z, yaw, pitch, focusId?] — yaw 0 faces north (−z), positive turns left. */
const VIEWS = [
  ['01-lobby-spawn', 0, 5.5, 0, 0.02],
  ['02-lobby-skylight', 0, 4, 0, 0.75],
  ['03-lobby-east', -2, 1, -Math.PI / 2 + 0.3, 0.05],
  ['04-passage', 0, -7, 0, 0],
  ['04b-passage-intro', 0.3, -9.5, Math.PI / 2, 0.05],
  ['05-night-entry', 0, -12, 0, 0.05],
  ['06-night-east', -2.5, -19, -Math.PI / 2 + 0.25, 0],
  ['07-night-west', 2.5, -19, Math.PI / 2 - 0.25, 0],
  ['08-night-dome', 0, -12.5, 0, 0.9],
  ['09-night-pool', -5, -12.4, -0.75, -0.1],
  ['10-night-bench', 1.5, -16.8, 0.25, -0.05],
  ['11-focus-starry', 0, -19, 0, 0, 'starry-night'],
  ['12-focus-cafe', 3, -18, -Math.PI / 2, 0, 'cafe-terrace'],
  // Leaves the close view with E: the walk should continue with no pause panel.
  ['13-return-from-focus', 3, -18, -Math.PI / 2, 0, 'cafe-terrace', 'KeyE'],
];

const browser = await playwright.chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
await page.goto(`${BASE}/?debug`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__museum, null, { timeout: 60000 });
await page.screenshot({ path: path.join(outDir, '00-start.png') });

const only = process.env.ONLY?.split(',');
for (const [name, x, z, yaw, pitch, focusId, thenKey] of VIEWS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleport(x, z, yaw, pitch), [x, z, yaw, pitch]);
  if (focusId) await page.evaluate((id) => window.__museum.focus(id), focusId);
  await page.waitForTimeout(focusId ? 4500 : 3500);
  if (thenKey) {
    await page.keyboard.press(thenKey);
    await page.waitForTimeout(2500);
    const pause = await page.locator('.screen.pause').count();
    if (pause) errors.push(`${name}: the pause screen is showing`);
  }
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log('shot', name);
}

if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await browser.close();
server.close();
process.exit(0);
