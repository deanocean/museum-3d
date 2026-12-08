#!/usr/bin/env node
/**
 * Review screenshots of Gallery VI, the hall of forms, and The Milkmaid's world.
 * Usage: npm run build && node scripts/shots-figurative.mjs [outDir]
 *        ONLY=f03,f05 node scripts/shots-figurative.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots');
await mkdir(outDir, { recursive: true });
const only = process.env.ONLY?.split(',');
const want = (name) => !only || only.some((o) => name.startsWith(o));

const { page, errors, close } = await openMuseum({ query: process.env.QUERY ?? 'debug' });
const shot = async (name, ms = 3500) => {
  await page.waitForTimeout(ms);
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log('shot', name);
};
const local = (x, z, yaw, pitch = 0) => page.evaluate((a) => window.__museum.teleportLocal('figurative', ...a), [x, z, yaw, pitch]);

// The hall, from just inside the gate, looking north at the far arc of windows.
if (want('f01')) { await local(0, 7.6, 0, 0.02); await shot('f01-hall-first-look', 6000); }
if (want('f02')) { await local(-2.5, 2, 0.5, -0.05); await shot('f02-hall-west'); }
if (want('f03')) { await page.evaluate(() => window.__museum.painterSpot('milkmaid')); await shot('f03-milkmaid-painter-spot', 6000); }
if (want('f04')) { await local(2.6, -2.2, 0.62, 0); await shot('f04-milkmaid-from-side'); }
if (want('f05')) { await local(0, -6.2, 0, 0); await shot('f05-milkmaid-close'); }
if (want('f06')) { await local(0, 2, 0, 0.9); await shot('f06-hall-overhead'); }
// Walk through the glass.
if (want('f07')) {
  // Start a metre from the glass: headless frame rates make walking slow.
  await local(0, -8.0, 0, 0);
  await page.waitForTimeout(1500);
  await page.keyboard.down('KeyW');
  for (let i = 0; i < 14; i++) {
    await page.waitForTimeout(500);
    const st = await page.evaluate(() => JSON.stringify({ cam: window.__museum.where?.(), s: window.__museum.state?.() }));
    console.log('  walking', st);
    if (st.includes('"world":"milkmaid"')) break;
  }
  await page.screenshot({ path: path.join(outDir, 'f07a-walking-in.png') });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, 'f07b-crossing.png') });
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, 'f07c-just-inside.png') });
  await shot('f07d-inside-settled', 2600);
}
// Inside the kitchen.
const inWorld = (dx, dz, yaw, pitch = 0) => page.evaluate((a) => window.__museum.enterWorld('milkmaid', ...a), [dx, dz, yaw, pitch]);
if (want('f08')) { await inWorld(0, -0.42, 0, 0); await shot('f08-kitchen-arrival', 3500); }
if (want('f09')) { await inWorld(1.0, -1.3, 0.75, -0.05); await shot('f09-kitchen-to-maid'); }
if (want('f10')) { await inWorld(0.6, -1.1, -0.9, -0.1); await shot('f10-kitchen-right-wall'); }
if (want('f11')) { await inWorld(0.4, -0.5, Math.PI, 0); await shot('f11-kitchen-looking-back'); }
if (want('f12')) { await inWorld(0.2, -1.2, 0.25, -0.45); await shot('f12-kitchen-table'); }

if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
