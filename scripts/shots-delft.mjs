#!/usr/bin/env node
/**
 * Review screenshots of Gallery VI (the Delft house), room-local coordinates.
 * Usage: npm run build && node scripts/shots-delft.mjs [outDir]
 *        ONLY=02,05 node scripts/shots-delft.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots-delft');
await mkdir(outDir, { recursive: true });

// [name, x, z, yaw (0 = −z, +π/2 = −x), pitch]
const VIEWS = [
  // The side passage from the lobby (outside the room's plan, beyond its front door at z = 9).
  ['00a-gang-from-lobby', 0, 16.6, 0, 0.02],
  ['00b-gang-mid', 0, 13, 0, 0.05],
  ['00c-gang-at-door', 0, 10.4, 0, 0],
  ['00d-gang-back', 0, 10.6, Math.PI, 0.02],
  ['01-hall-entry', 0, 8.4, 0, 0.02],
  ['02-hall-west-frame', 1.5, 6.2, Math.PI / 2 - 0.25, 0.02],
  ['03-footprint-kitchen', -2.3, 4.9, Math.PI / 2, -0.05],
  ['04-kitchen-threshold', -3.6, 4.9, Math.PI / 2, -0.06],
  ['05-kitchen-inside', -4.5, 3.4, Math.PI / 2 + 0.6, -0.15],
  ['06-kitchen-table', -4.4, 4.7, Math.PI / 2 + 0.4, -0.45],
  ['07-kitchen-back-to-hall', -6.3, 4.4, -Math.PI / 2, 0.0],
  ['08-hall-north-curtain', -0.5, 5.2, 0.15, 0.05],
  ['09-hall-east', -1.5, 5.5, -Math.PI / 2 + 0.2, 0.05],
  ['10-hall-back-to-gate', 0, 2.6, Math.PI, 0.1],
  ['11-original-milkmaid', -2.6, 7.7, Math.PI / 2, 0],
  ['12-ceiling', 0, 7.5, 0, 0.7],
  ['13-hall-sw-corner', 2.5, 3.5, Math.PI * 0.75, 0.02],
  ['14-hall-kast', -1.5, 3.5, -Math.PI / 2 - 0.5, 0.02],
  ['15-footprint-courtyard', 0, 4.1, 0, 0],
  ['16-courtyard-in', 0.3, 0.2, 0.3, 0],
  ['17-courtyard-deep', -1.1, -3, 0, 0],
  ['18-courtyard-back', 0.3, -0.5, Math.PI, 0.05],
];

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
