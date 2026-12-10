#!/usr/bin/env node
/**
 * Review screenshots of the Little Street outside the Delft house's east frame, room-local coordinates.
 * Usage: npm run build && node scripts/shots-street.mjs [outDir]
 *        ONLY=s1,s3 node scripts/shots-street.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots-street');
await mkdir(outDir, { recursive: true });

// [name, x, z, yaw (0 = −z, +π/2 = −x), pitch]
const VIEWS = [
  ['s1-footprint', 1.1, 5, -Math.PI / 2, 0],
  ['s2-landing', 5.0, 5.2, -Math.PI / 2, -0.05],
  ['s3-street-facade', 8.6, 7.5, -Math.PI / 2 - 0.25, 0.32],
  ['s4-facade-close', 11.6, 6.8, -Math.PI / 2 + 0.35, 0.1],
  ['s5-gable', 9.5, 6.5, -Math.PI / 2, 0.75],
  // The review set: the main house close, both ends of the street, the hall's own front, the garden through the passage.
  ['r-out', 5.0, 5.2, -Math.PI / 2, 0.12],
  ['r-north', 6.8, -2.2, Math.PI, 0.08],
  ['r-south', 6.8, 14.0, 0, 0.08],
  ['r-back', 9.3, 5, Math.PI / 2, 0.22],
  ['r-hallfront', 9.3, 13.6, 0.75, 0.18],
  ['r-garden', -1.1, -5.1, 0, 0.2],
]

const { page, errors, close } = await openMuseum();
const only = process.env.ONLY?.split(',');
// Models load slowly in the headless browser: wait in the house first.
await page.evaluate(() => window.__museum.teleportLocal('figurative', 0, 5, 0, 0));
await page.waitForTimeout(22000);
for (const [name, x, z, yaw, pitch] of VIEWS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleportLocal('figurative', x, z, yaw, pitch), [x, z, yaw, pitch]);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log('shot', name);
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
