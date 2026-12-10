#!/usr/bin/env node
/** Walks from the lobby centre west through wall 6 into the garden, a shot per step (world coords). */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';
const outDir = path.resolve(process.argv[2] ?? 'shots-walk');
await mkdir(outDir, { recursive: true });
const { page, errors, close } = await openMuseum({ viewport: { width: 960, height: 600 } });
await page.waitForTimeout(Number(process.env.WAIT ?? 8000));
const xs = (process.env.XS ?? '-1,-4,-6.5,-7.5,-8.3,-9,-9.6,-10.3,-11,-11.8,-13,-14.5').split(',').map(Number);
const yaw = Number(process.env.YAW ?? Math.PI / 2);
for (const x of xs) {
  await page.evaluate(([x, yaw]) => window.__museum.teleport(x, 0, yaw, 0), [x, yaw]);
  await page.waitForTimeout(2500);
  const info = await page.evaluate(() => ({ ...window.__museum.where(), ...window.__museum.info() }));
  await page.screenshot({ path: path.join(outDir, `x${x}.png`), timeout: 180000 });
  console.log('shot', x, JSON.stringify(info));
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
