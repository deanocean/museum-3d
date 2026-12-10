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
  ['01-landing', 0, -3.4, 0, 0.0],
  ['01b-arch-back', 0, -4.5, Math.PI, 0.05],
  ['02-bridge-profile', 0, -5.5, -0.8, 0.0],
  ['03-on-bridge', 4.2, -9.1, -Math.PI / 2, 0.0],
  ['04-bridge-top-back', 6.8, -9.1, Math.PI / 2 + 0.25, -0.05],
  ['05-easel-view', 14.0, -10.0, 1.42, -0.06],
  ['05b-easel-side', 13.6, -11.6, 2.39, -0.12],
  ['06-easel-and-bridge', 15.6, -9.6, 1.5, -0.02],
  ['07-island-back', 15.5, -8.5, Math.PI / 2 - 0.2, 0.0],
  // Noon among the lilies (GARDEN.noon): the pergola, the deck, the 1906 Water Lilies.
  ['08-pergola-mouth', 15.6, -9.5, -Math.PI / 2, 0.0],
  ['09-pergola-inside', 21.5, -9.5, -Math.PI / 2, 0.05],
  ['10-noon-arrive', 28.5, -9.5, -Math.PI / 2 - 0.15, -0.05],
  ['11-noon-easel-view', 38.05, -10.0, -1.855, -0.04],
  ['12-noon-willow', 38.4, -11.4, -0.25, 0.05],
  ['13-noon-south', 40.5, -8.0, Math.PI - 0.5, -0.08],
  ['14-noon-back', 40.8, -7.9, Math.PI / 2 - 0.3, 0.0],
];

// QUERY=debug&msaa shoots the same views with multisampling on in the garden (to compare edges).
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
