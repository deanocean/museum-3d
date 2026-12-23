#!/usr/bin/env node
/**
 * Review screenshots of Gallery IV (the sanctuary), room-local coordinates.
 * Usage: npm run build && node scripts/shots-temple.mjs [outDir]
 *        ONLY=02,05 node scripts/shots-temple.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots-temple');
await mkdir(outDir, { recursive: true });

// [name, x, z, yaw (0 = −z, +π/2 = −x), pitch, lift]
const VIEWS = [
  ['01-entry', 0, -2.7, 0, 0.06],
  ['02-nave', 0, -7.5, 0, 0.12],
  ['03-loggia', -0.6, -11.2, Math.PI / 2 - 0.25, 0.03],
  ['04-bacchus', -0.6, -12, Math.PI / 2, 0.04],
  ['05-madonna', 0.9, -12.1, -Math.PI / 2, 0.14],
  ['06-crossing', 0, -21, 0, 0.1],
  ['07-dome', 0, -24.5, 0, 0.95],
  ['08-dais', 0, -26, 0, 0.12],
  ['09-west', 1.2, -26, Math.PI / 2, 0.05],
  ['10-venus', -5.8, -26, Math.PI / 2, 0],
  ['11-sea-right', -7.6, -24, Math.PI / 2 - 0.75, 0],
  ['12-east', -1.2, -26, -Math.PI / 2, 0.05],
  ['13-primavera', 5.8, -26, -Math.PI / 2, 0],
  ['14-grove-side', 7.6, -28.4, -Math.PI / 2 - 0.6, 0.05],
  ['15-chapel', 0, -31.5, 0, 0.1],
  ['16-fresco', 0, -34.2, 0, 0.1],
  ['17-back', 0, -28.8, Math.PI, 0.12],
  ['18-statue', -1.6, -17.2, Math.PI / 2 - 0.25, 0.16],
  ['20-first-bay', 1.6, -6, Math.PI / 2, 0.14],
  ['21-floor', 0, -10, 0, -0.45],
  ['22-statue-near', -2.4, -18, Math.PI / 2, 0.2],
  ['23-ceiling', 0, -3.4, 0, 0.62],
  ['19-vault', 0, -16, 0, 0.7],
];

const { page, errors, close } = await openMuseum({ viewport: { width: Number(process.env.W ?? 1280), height: Number(process.env.H ?? 720) } });
const only = process.env.ONLY?.split(',');
await page.evaluate(() => window.__museum.teleportLocal('temple', 0, -10, 0, 0));
await page.waitForFunction(() => window.__templeReady, null, { timeout: 120000 }).catch(() => console.log('(temple not ready)'));
await page.waitForTimeout(4000);
// From here on frames are drawn only when asked for: software rendering is slow, and a view needs just a few.
await page.evaluate(() => {
  let queue = [];
  let now = performance.now();
  window.requestAnimationFrame = (f) => (queue.push(f), queue.length);
  window.__step = (n) => {
    for (let i = 0; i < n; i++) {
      const q = queue;
      queue = [];
      now += 100;
      for (const f of q) f(now);
    }
    return document.querySelector('canvas').toDataURL('image/jpeg', 0.9);
  };
});
await page.waitForTimeout(400);
for (const [name, x, z, yaw, pitch, lift = 0] of VIEWS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  const url = await page.evaluate(([x, z, yaw, pitch, lift]) => {
    window.__museum.lift(lift);
    window.__museum.teleportLocal('temple', x, z, yaw, pitch);
    return window.__step(4);
  }, [x, z, yaw, pitch, lift]);
  await writeFile(path.join(outDir, `${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  console.log('shot', name);
}
if (errors.length) console.log('PAGE ERRORS:\n' + [...new Set(errors)].slice(0, 12).join('\n'));
await close();
process.exit(0);
