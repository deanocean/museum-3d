#!/usr/bin/env node
/**
 * Looks for broken pixels (NaN, infinite) over the whole of Gallery IV: one of them is spread by the
 * bloom into a black flash. Stands on a grid, turning a little at each step, and probes the raw frame.
 * Usage: npm run build && node scripts/nan-temple.mjs [part] [parts]
 */
import { openMuseum } from './lib/headless.mjs';

const [part, parts] = [Number(process.argv[2] ?? 0), Number(process.argv[3] ?? 1)];
const { page, close } = await openMuseum({ viewport: { width: 320, height: 200 } });
await page.evaluate(() => window.__museum.teleportLocal('temple', 0, -10, 0, 0));
await page.waitForFunction(() => window.__templeReady, null, { timeout: 60000 });
await page.waitForTimeout(2500);
// No more frames: only the probes draw.
await page.evaluate(() => (window.requestAnimationFrame = () => 0));
const views = [];
for (let z = -1.5; z > -37; z -= 1.5) for (let x = -8; x <= 8; x += 2) {
  const wide = z < -21.8 && z > -30.2;
  if (Math.abs(x) > (z > -3.2 ? 1 : wide ? 8 : 4)) continue;
  for (const k of [0, 1, 2, 3]) views.push([x, z, views.length * 0.35 + (k * Math.PI) / 2, k % 2 ? 0.25 : -0.12]);
}
let bad = 0;
let done = 0;
const mine = views.filter((_, i) => i % parts === part);
const t0 = Date.now();
for (const v of mine) {
  if (Date.now() - t0 > Number(process.env.SECONDS_MAX ?? 45) * 1000) break;
  done++;
  const r = await page.evaluate(([x, z, yaw, p]) => window.__museum.probeHdrLocal('temple', x, z, yaw, p), v);
  if (r.nan || r.inf || r.huge) {
    bad++;
    console.log(v.map((a) => a.toFixed(2)).join(' '), JSON.stringify({ nan: r.nan, inf: r.inf, huge: r.huge, where: r.where.slice(0, 3) }));
  }
}
const n = done;
console.log(`part ${part}: ${n} views, ${bad} bad`);
await close();
process.exit(0);
