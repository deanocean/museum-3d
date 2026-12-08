#!/usr/bin/env node
/**
 * Renders review screenshots of the built site with headless Chrome.
 * Usage: npm run build && node scripts/screenshots.mjs [outDir]
 *        ONLY=05,06 node scripts/screenshots.mjs   (only views whose name starts so)
 * Needs Playwright (global or local) and a Chrome/Chromium binary.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots');
await mkdir(outDir, { recursive: true });

const VIEWS = [
  ['01-lobby-spawn', 0, 5.5, 0, 0.02],
  ['02-lobby-skylight', 0, 4, 0, 0.75],
  ['03-lobby-east', -2, 1, -Math.PI / 2 + 0.3, 0.05],
  ['04-passage', 0, -7, 0, 0],
  ['04b-passage-intro', 0.3, -11.5, Math.PI / 2, 0.05],
  ['05-night-entry', 0, -16.0, 0, 0.05],
  ['06-night-east', -1.5, -21.0, -Math.PI / 2 + 0.4, 0.02],
  ['07-night-west', 1.5, -21.0, Math.PI / 2 - 0.4, 0.02],
  ['08-night-sky', 0, -17.5, 0, 0.6],
  ['08b-night-sky-south', 0, -22.0, Math.PI, 0.45],
  ['09-night-back', 0, -24.5, Math.PI, 0.02],
  ['10-night-bench', 0.8, -18.8, 0.1, -0.05],
  ['11-focus-starry', 0, -25.5, 0, 0, 'starry-night'],
  ['12-focus-cafe', 2, -24.0, -Math.PI / 4, 0, 'cafe-terrace'],
  // Leaves the close view with E: the walk should continue with no pause panel.
  ['13-return-from-focus', 2, -24.0, -Math.PI / 4, 0, 'cafe-terrace', 'KeyE'],
];

const { page, errors, close } = await openMuseum();
await page.screenshot({ path: path.join(outDir, '00-start.png') });

const only = process.env.ONLY?.split(',');
for (const [name, x, z, yaw, pitch, focusId, thenKey] of VIEWS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleport(x, z, yaw, pitch), [x, z, yaw, pitch]);
  if (focusId) await page.evaluate((id) => window.__museum.focus(id), focusId);
  await page.waitForTimeout(focusId ? 4500 : 3500);
  if (thenKey) {
    await page.keyboard.press(thenKey);
    await page.waitForTimeout(2500);
    const pause = await page.locator('.screen.pause').count();
    if (pause) errors.push(`${name}: the pause screen is showing`);
  }
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log('shot', name);
}

if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
