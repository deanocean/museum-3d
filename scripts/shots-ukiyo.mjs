#!/usr/bin/env node
/**
 * Review screenshots of Gallery II (the floating world), room-local coordinates.
 * Usage: npm run build && node scripts/shots-ukiyo.mjs [outDir]
 *        ONLY=02,05 node scripts/shots-ukiyo.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots-ukiyo');
await mkdir(outDir, { recursive: true });

// [name, room, x, z, yaw (0 = −z, +π/2 = −x), pitch, overview?]
const VIEWS = [
  ['00-lobby-door', 'lobby', 3, 0, -Math.PI / 2, 0.05],
  ['01-cloth-first', 'ukiyo', 0, 7.7, 0, 0.05],
  ['02-cloth-mid', 'ukiyo', -0.3, 4.6, 0.05, 0.08],
  ['03-cloth-last', 'ukiyo', 0.3, 1.5, 0, 0.0],
  ['04-landing', 'ukiyo', 0, -1.5, 0, 0.0],
  ['05-landing-left', 'ukiyo', 0.5, -2, 0.7, 0.0],
  ['06-station-wave', 'ukiyo', -15, -20.5, 0.35, 0.12],
  ['07-boardwalk-wave', 'ukiyo', -10.7, -28, 0.6, 0.15],
  ['08-plum', 'ukiyo', -8, -35.6, -0.35, 0.0],
  ['09-bridge-station', 'ukiyo', 4, -20, -Math.PI / 2 + 0.25, 0.0],
  ['10-bridge-back', 'ukiyo', 4, -31, Math.PI, 0.0],
  ['11-back-to-gate', 'ukiyo', 0, -6, Math.PI, 0.1],
  ['12-overview', 'ukiyo', 0, -2, 0, 0, [-3, 46, 10, -3, -21]],
  ['13-overview-low', 'ukiyo', 0, -2, 0, 0, [22, 22, 6, -4, -24]],
];

const { page, errors, close } = await openMuseum();
const only = process.env.ONLY?.split(',');
for (const [name, room, x, z, yaw, pitch, over] of VIEWS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await page.evaluate(([room, x, z, yaw, pitch]) => window.__museum.teleportLocal(room, x, z, yaw, pitch), [room, x, z, yaw, pitch]);
  if (over) await page.evaluate((o) => window.__ukiyo.overview(...o), over);
  await page.waitForTimeout(5000);
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  if (over) await page.evaluate(() => window.__ukiyo.off());
  console.log('shot', name);
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
