#!/usr/bin/env node
/**
 * Review screenshots of the boat into the garden of light, on both sides of its mist.
 * Usage: npm run build && node scripts/shots-ferry.mjs outDir leg,s,dir[,look] …
 *   leg = harbour | garden, s = metres along that leg, dir = 1 (in) | -1 (out), look = extra yaw
 *   e.g. harbour,2,-1  harbour,8,1  garden,4.4,1  garden,8,1
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const [out = 'shots-ferry', ...given] = process.argv.slice(2);
const views = given.length ? given : ['harbour,2,1', 'harbour,8,1', 'garden,4.4,1', 'garden,6.2,1', 'garden,8,1', 'garden,10,1', 'harbour,2,-1'];
const outDir = path.resolve(out);
await mkdir(outDir, { recursive: true });

const SMALL = { width: 320, height: 200 };
const { page, errors, close } = await openMuseum({ viewport: SMALL });
let side = '';
for (const view of views) {
  const [leg, s, dir, look = 0] = view.split(',').map((v, i) => (i ? Number(v) : v));
  if (side !== leg) {
    side = leg;
    await page.setViewportSize(SMALL);
    await page.evaluate(() => window.__museum.teleport(-17, 0, Math.PI / 2, -0.05));
    if (leg === 'garden') {
      await page.waitForFunction(() => window.__museum.where().galleries.garden === 'ready', null, { timeout: 120000 });
      await page.evaluate(() => window.__museum.teleportLocal('garden', -4.6, -4, 0, 0));
    }
    await page.waitForTimeout(5000);
  }
  await page.evaluate(([l, at, d, k]) => window.__ferry.ride(l, at, d, k), [leg, s, dir, look]);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: path.join(outDir, `${leg}-${s}-${dir}-${look}.png`), timeout: 180000 });
  console.log('shot', view, JSON.stringify(await page.evaluate(() => window.__ferry.state())));
}
if (errors.length) console.log('PAGE ERRORS:\n' + [...new Set(errors)].join('\n'));
await close();
process.exit(0);
