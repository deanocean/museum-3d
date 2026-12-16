#!/usr/bin/env node
/**
 * Review screenshots of Gallery V (the theatre of light), room-local coordinates.
 * Usage: npm run build && node scripts/shots-theater.mjs [outDir]
 *        ONLY=02,05 node scripts/shots-theater.mjs
 * A sixth field lifts the eye that many metres (overhead views of the plan).
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots-theater');
await mkdir(outDir, { recursive: true });

// [name, x, z, yaw (0 = −z, +π/2 = −x), pitch, lift]
const VIEWS = [
  // From above, the whole plan; then an oblique look in from the corridor's end.
  ['00-plan', 3, -25, 0, -Math.PI / 2 + 0.001, 44],
  ['00b-overview', 0, -3.6, 0.05, -0.62, 20],
  ['00c-overview-stage', -6, -14, -0.75, -0.5, 14],
  ['01-corridor', 0, -2.6, 0, 0.12],
  ['02-top-walkway', 1.2, -6.8, 0.1, -0.08],
  ['03-aisle', 3, -11.5, 0, -0.04],
  ['04-orchestra', 3, -22, 0, 0.12],
  ['05-forestage', 3, -29.5, 0, 0.02],
  // The wing flats' cut skyline from the boards, and a bay lit as the visitor reaches it.
  ['05b-flats', 4.5, -29.2, 0.75, 0.22],
  ['05c-bay-L1-approach', 3.4, -33.2, 1.15, 0.05],
  ['06-bay-L1', 0.5, -33.5, Math.PI / 2, 0.05],
  ['07-bay-R1', 7.6, -33.5, -Math.PI / 2, 0.0],
  ['08-bay-L2', -1.8, -38.5, Math.PI / 2, 0.0],
  ['09-bay-R2', 5.5, -38.5, -Math.PI / 2, 0.05],
  ['10-night-watch', 3, -41.5, 0, 0.08],
  ['11-stage-back', 3, -44, Math.PI, 0.05],
];

const { page, errors, close } = await openMuseum();
const only = process.env.ONLY?.split(',');
let first = true;
for (const [name, x, z, yaw, pitch, lift = 0] of VIEWS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await page.evaluate(([x, z, yaw, pitch, lift]) => {
    window.__museum.lift(lift);
    window.__museum.teleportLocal('theater', x, z, yaw, pitch);
  }, [x, z, yaw, pitch, lift]);
  // The first time, wait for the model (about 10 MB) to load and its shaders to compile.
  if (first) await page.waitForFunction(() => window.__theaterReady, null, { timeout: 120000 }).catch(() => console.log('(theatre not ready)'));
  first = false;
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log('shot', name);
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
