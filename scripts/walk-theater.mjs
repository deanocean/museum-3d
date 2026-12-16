#!/usr/bin/env node
/**
 * The way into Gallery V (the theatre of light) and out again, a step at a time, room-local
 * coordinates: up the dark corridor, the door at its top swinging open, the first look at the stage;
 * then back out through the door and down to the curtains at the lobby end.
 * Usage: npm run build && node scripts/walk-theater.mjs [outDir]
 *        ONLY=03,04 node scripts/walk-theater.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'walk-theater');
await mkdir(outDir, { recursive: true });

// [name, x, z, yaw (0 = −z), pitch, wait ms after arriving]
const STEPS = [
  ['01-passage', 0, 3.2, 0, 0.02, 4000],
  ['02-curtains', 0, 0.6, 0, 0.02, 2500],
  ['03-corridor-foot', 0, -1.2, 0, 0.1, 2500],
  ['04-corridor-mid', 0, -2.4, 0, 0.1, 2500],
  ['05-crack', 0.5, -3.0, 0.05, 0.06, 2500],
  ['06-door-opening', 0, -4.0, 0.05, 0.02, 1200],
  ['07-door-open', 0, -4.0, 0.05, 0.0, 4500],
  ['07b-threshold', -0.1, -5.3, 0.15, -0.04, 2500],
  ['08-first-look', 0.2, -7.0, 0.15, -0.1, 3000],
  ['09-house-to-door', 1.6, -8.6, Math.PI - 0.15, 0.05, 3000],
  ['10-leaving', 0.2, -4.6, Math.PI, 0.0, 3500],
  ['11-corridor-down', 0, -2.4, Math.PI, -0.05, 2500],
  ['12-curtains-out', 0, -0.9, Math.PI, 0.0, 2000],
];

const { page, errors, close } = await openMuseum();
const only = process.env.ONLY?.split(',');
await page.evaluate(() => window.__museum.teleportLocal('theater', 0, 3.2, 0, 0));
await page.waitForFunction(() => window.__theaterReady, null, { timeout: 120000 }).catch(() => console.log('(theatre not ready)'));
for (const [name, x, z, yaw, pitch, wait] of STEPS) {
  await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleportLocal('theater', x, z, yaw, pitch), [x, z, yaw, pitch]);
  await page.waitForTimeout(wait);
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log('shot', name);
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
