#!/usr/bin/env node
/**
 * Review screenshots of the boat into the garden of light (GARDEN.ferry): the landing in the mist,
 * stills along the crossing as the mist lifts, and the visitor set ashore.
 * Usage: npm run build && node scripts/shots-ferry.mjs [outDir]    (ONLY=f02,f05 to pick)
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots-ferry');
await mkdir(outDir, { recursive: true });

// [name, kind, ...]: 'at' = stand at (x, z, yaw, pitch); 'ride' = in the boat f of the way (dir, extra look yaw, pitch).
const VIEWS = [
  ['f00-door', 'at', 0, 14.9, 0, -0.2],
  ['f00b-steps', 'at', 0.9, 12.3, 2.75, 0.06],
  ['f01-quay', 'at', 0.7, 12.9, 0.12, -0.12],
  ['f02-mist', 'ride', 0.25, 1, 0, -0.05],
  ['f03-willows', 'ride', 0.5, 1, 0, 0],
  ['f04-water', 'ride', 0.62, 1, 0, -0.1],
  ['f05-lilies', 'ride', 0.74, 1, 0.15, -0.12],
  ['f06-sun', 'ride', 0.86, 1, 0, -0.02],
  ['f07-arrive', 'ride', 0.97, 1, 0.3, -0.04],
  ['f08-ashore', 'at', -2.35, -0.95, 0.1, -0.04],
  ['f08b-canvas', 'at', -2.35, -0.95, 0.45, -0.06],
  ['f09-back', 'at', -2.9, -1.2, Math.PI - 0.35, -0.04],
  ['f10-out-mist', 'ride', 0.45, -1, 0, 0],
  ['f11-jetty', 'at', -4.7, -4.6, -2.6, -0.1],
];

const { page, errors, close } = await openMuseum({ query: process.env.QUERY ?? 'debug' });
await page.waitForTimeout(Number(process.env.WAIT ?? 8000));
const only = process.env.ONLY?.split(',');
for (const [name, kind, a, b, c, d] of VIEWS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  if (kind === 'at') {
    await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleportLocal('garden', x, z, yaw, pitch), [a, b, c, d]);
  } else {
    // Into the garden first (on the west shore, so the world is on screen), then into the boat.
    await page.evaluate(([pitch]) => window.__museum.teleportLocal('garden', -4.6, -4.0, 0, pitch), [d]);
    await page.waitForTimeout(800);
    await page.evaluate(([f, dir, look]) => window.__ferry.ride(f, dir, look), [a, b, c]);
  }
  await page.waitForTimeout(Number(process.env.SETTLE ?? 4000));
  await page.screenshot({ path: path.join(outDir, `${name}.png`), timeout: 180000 });
  console.log('shot', name, JSON.stringify(await page.evaluate(() => window.__ferry?.state())));
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
