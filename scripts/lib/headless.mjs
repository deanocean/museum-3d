/**
 * Shared by the review and bake scripts: serves dist/ on a free port and opens
 * it in headless Chrome (SwiftShader WebGL) with ?debug, so window.__museum is there.
 * Needs Playwright (global or local) and a Chrome/Chromium binary.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require(path.join(process.env.PLAYWRIGHT_PATH ?? '/usr/local/lib/node_modules', 'playwright'));
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream' };

export async function openMuseum({ query = 'debug', viewport = { width: 1440, height: 900 } } = {}) {
  const DIST = path.resolve(process.env.DIST ?? 'dist');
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
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' || m.text().startsWith('[theater]')) && errors.push(m.text()));
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await page.goto(`http://localhost:${server.address().port}/?${query}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__museum, null, { timeout: 60000 });
  const close = async () => {
    await browser.close();
    server.close();
  };
  return { page, errors, close };
}
