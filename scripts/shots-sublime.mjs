#!/usr/bin/env node
/**
 * Review screenshots of Gallery VII (the sublime summit), room-local coordinates.
 * Usage: npm run build && node scripts/shots-sublime.mjs [outDir]
 *        ONLY=02,05 node scripts/shots-sublime.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots-sublime');
await mkdir(outDir, { recursive: true });

// [name, x, z, yaw (0 = −z, +π/2 = −x), pitch]
const VIEWS = [
  ['00-passage', 0, 2.4, 0, 0.0],
  ['01-arrival', 0, -3, 0, 0.03],
  ['02-temeraire', -3, -12, Math.PI / 2, 0.02],
  ['03-ridge-to-raft', 0, -13.5, -0.55, 0.0],
  ['04-raft', 3, -20, -Math.PI / 2, 0.05],
  ['05-to-summit', 0, -26, 0, 0.0],
  ['06-wanderer', 0, -32, 0, 0.02],
  ['07-summit-down', 3.4, -33, -Math.PI / 2 + 0.3, -0.35],
  ['08-summit-back', 0, -34, Math.PI, 0.0],
];

const { page, errors, close } = await openMuseum();
const only = process.env.ONLY?.split(',');
for (const [name, x, z, yaw, pitch] of VIEWS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleportLocal('sublime', x, z, yaw, pitch), [x, z, yaw, pitch]);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log('shot', name);
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
