#!/usr/bin/env node
/**
 * Patrol of the whole Delft house and its outdoor spaces: from each standpoint, four
 * directions level plus one up and one down, joined into one contact sheet per
 * standpoint, so nothing is checked only from the usual review views.
 * Usage: npm run build && node scripts/patrol-delft.mjs [outDir]   (ONLY=hall,street to pick areas)
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'patrol-delft');
await mkdir(outDir, { recursive: true });

// [area, name, x, z] room-local.
const SPOTS = [
  ['gang', 'gang-mid', 0, 13],
  ['hall', 'hall-nw', -3, 2],
  ['hall', 'hall-ne', 3, 2.2],
  ['hall', 'hall-sw', -3, 8],
  ['hall', 'hall-se', 3, 8],
  ['hall', 'hall-mid', 0, 5],
  ['kitchen', 'kitchen-n', -5.2, 3.4],
  ['kitchen', 'kitchen-s', -6.1, 5.2],
  ['courtyard', 'court-front', -1, -0.3],
  ['courtyard', 'court-shed', 0.7, -0.3],
  ['courtyard', 'court-passage', -1.1, -3.6],
  ['courtyard', 'court-garden', -1.1, -5.1],
  ['street', 'landing', 4.9, 5],
  ['street', 'street-south', 8.5, -1.5],
  ['street', 'street-mid', 9.5, 5.5],
  ['street', 'street-north', 8.5, 13.5],
];
const DIRS = [['n', 0, 0], ['w', Math.PI / 2, 0], ['s', Math.PI, 0], ['e', -Math.PI / 2, 0], ['up', 0, 1.2], ['down', Math.PI / 2, -1.1]];

const { page, errors, close } = await openMuseum();
await page.setViewportSize({ width: 960, height: 600 });
const only = process.env.ONLY?.split(',');
await page.evaluate(() => window.__museum.teleportLocal('figurative', 0, 5, 0, 0));
await page.waitForTimeout(25000);
for (const [area, name, x, z] of SPOTS) {
  if (only && !only.includes(area)) continue;
  for (const [d, yaw, pitch] of DIRS) {
    await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleportLocal('figurative', x, z, yaw, pitch), [x, z, yaw, pitch]);
    await page.waitForTimeout(1800);
    await page.screenshot({ path: path.join(outDir, `${name}-${d}.png`) });
  }
  console.log('patrolled', name);
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
