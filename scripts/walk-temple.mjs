#!/usr/bin/env node
/**
 * The way into Gallery IV (the temple of myth) and out again, a step at a time, room-local coordinates.
 * Usage: npm run build && node scripts/walk-temple.mjs [outDir]
 *        ONLY=03,04 node scripts/walk-temple.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'walk-temple');
await mkdir(outDir, { recursive: true });

// [name, x, z, yaw (0 = −z), pitch, wait ms after arriving]
const STEPS = [
  ['01-lobby-side', 0, 4.4, 0, 0.02, 3000],
  ['02-passage', 0, 2.4, 0, 0.02, 2500],
  ['03-veil', 0, 0.7, 0, 0.02, 2000],
  ['04-first-look', 0, -1.4, 0, 0.04, 4000],
  ['05-to-door', 0, -4.2, Math.PI, 0.02, 3000],
  ['06-leaving', 0, -1.6, Math.PI, 0.0, 2500],
  ['07-passage-out', 0, 1.2, Math.PI, 0.0, 2500],
];

const { page, errors, close } = await openMuseum({ viewport: { width: 1280, height: 720 } });
const only = process.env.ONLY?.split(',');
await page.evaluate(() => window.__museum.teleportLocal('temple', 0, 4.4, 0, 0));
await page.waitForFunction(() => window.__templeReady, null, { timeout: 120000 }).catch(() => console.log('(temple not ready)'));
for (const [name, x, z, yaw, pitch, wait] of STEPS) {
  await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleportLocal('temple', x, z, yaw, pitch), [x, z, yaw, pitch]);
  await page.waitForTimeout(wait);
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await page.screenshot({ path: path.join(outDir, `${name}.png`), timeout: 120000 });
  console.log('shot', name);
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
