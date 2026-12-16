#!/usr/bin/env node
/**
 * Walks through the floating world's hall of cloth from the lobby to the sea in small
 * teleport steps (so the cloth's springs see a body moving), a shot as each layer is pushed.
 * Usage: npm run build && node scripts/walk-ukiyo-cloth.mjs [outDir]
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots-ukiyo-walk');
await mkdir(outDir, { recursive: true });
const { page, errors, close } = await openMuseum();
const x = Number(process.env.X ?? 0.3);
// s: metres in from the lobby end (room-local z = 8 − s).
const shots = new Set((process.env.AT ?? '1.25,2.25,3.2,4.15,5.1,6.05,7.2,7.9').split(',').map(Number));
await page.evaluate(([x]) => window.__museum.teleportLocal('ukiyo', x, 8.6, 0, 0.04), [x]);
await page.waitForTimeout(3000);
for (let s = -0.6; s <= 8.4; s += 0.1) {
  const sr = Math.round(s * 100) / 100;
  await page.evaluate(([x, z]) => window.__museum.teleportLocal('ukiyo', x, z, 0, 0.04), [x, 8 - sr]);
  await page.waitForTimeout(90);
  for (const at of shots)
    if (Math.abs(at - sr) < 0.05) {
      await page.screenshot({ path: path.join(outDir, `s${at.toFixed(2)}.png`) });
      console.log('shot', at);
    }
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
