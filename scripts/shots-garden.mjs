#!/usr/bin/env node
/**
 * Review screenshots of Gallery III (the garden of light), room-local coordinates.
 * Usage: npm run build && node scripts/shots-garden.mjs [outDir]
 *        ONLY=02,05 node scripts/shots-garden.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots-garden');
await mkdir(outDir, { recursive: true });

// [name, x, z, yaw (0 = −z, +π/2 = −x), pitch]
const VIEWS = [
  ['00-passage', 0, 2.4, 0, 0.0],
  ['01-landing', 0, -3.0, 0, 0.0],
  ['02-painting-view', 0.1, -4.2, -0.12, -0.02],
  ['03-west-shore', -4.6, -6.4, 0.15, 0.0],
  ['04-on-bridge', -1.6, -11.1, -Math.PI / 2, 0.0],
  ['05-bridge-back', 1.6, -11.1, Math.PI / 2 - 0.2, -0.05],
  ['06-island', 6.4, -10.6, Math.PI - 0.7, -0.05],
  ['07-willow', -4.6, -9.4, Math.PI / 2 - 0.1, 0.12],
  ['08-pergola-mouth', 8.2, -11.1, -Math.PI / 2, 0.0],
  ['09-pergola-inside', 14.4, -11.1, -Math.PI / 2, 0.05],
  ['10-noon-arrive', 19.6, -11.1, -Math.PI / 2 - 0.15, -0.05],
  ['11-noon-easel-view', 23.25, -11.4, -1.855, -0.04],
  ['12-noon-willow', 23.6, -12.8, -0.25, 0.05],
  ['13-noon-south', 25.7, -9.4, Math.PI - 0.5, -0.08],
  ['14-noon-back', 26.0, -9.3, Math.PI / 2 - 0.3, 0.0],
  ['15-pads-close', 1.0, -6.6, -0.3, -0.75],
];

const { page, errors, close } = await openMuseum({ query: process.env.QUERY ?? 'debug' });
await page.waitForTimeout(Number(process.env.WAIT ?? 8000));
const only = process.env.ONLY?.split(',');
for (const [name, x, z, yaw, pitch] of VIEWS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleportLocal('garden', x, z, yaw, pitch), [x, z, yaw, pitch]);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(outDir, `${name}.png`), timeout: 180000 });
  console.log('shot', name);
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
