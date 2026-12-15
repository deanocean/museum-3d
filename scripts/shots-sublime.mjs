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
  ['01-arrival', 0, -1.5, 0, 0.04],
  ['02-temeraire', -2.6, -11.5, Math.PI / 2, 0.06],
  ['03-crest', 0, -15.2, 0.15, 0.06],
  ['04-raft', 4.2, -21.5, -Math.PI / 2, 0.1],
  ['05-climb', 0, -25.8, 0, 0.16],
  ['06-wanderer', 0.4, -33.6, 0.25, 0.0],
  ['06b-summit-view', 0.5, -36.8, -0.15, -0.08],
  ['07-summit-down', 2.4, -36.6, -Math.PI / 2 + 0.6, -0.4],
  ['08-summit-back', 0, -35, Math.PI, -0.12],
  ['09-crest-abyss', 0.4, -7, -Math.PI / 2 - 0.2, -0.45],
  // The storm: a strike held in the sky between the tall spire and the raft (az is local, 0 = −z; this view faces about +20°), seen from the raft's outcrop.
  ['10-storm-strike', 1.5, -21, -0.6, 0.15, { strike: [22, 36, 0.55] }],
];

const { page, errors, close } = await openMuseum();
const only = process.env.ONLY?.split(',');
for (const [name, x, z, yaw, pitch, extra] of VIEWS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleportLocal('sublime', x, z, yaw, pitch), [x, z, yaw, pitch]);
  await page.waitForTimeout(3500);
  if (extra?.strike) {
    await page.evaluate((s) => window.__sublime.strike(...s), extra.strike);
    await page.waitForTimeout(Number(process.env.STRIKE_WAIT ?? 6000));
  }
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  if (extra?.strike) await page.evaluate(() => window.__sublime.strike(0, 40, 0));
  console.log('shot', name);
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
