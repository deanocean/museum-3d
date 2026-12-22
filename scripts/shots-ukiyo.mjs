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
  // The hall of cloth, s metres in from the lobby (room-local z = 8 − s), looking toward the sea.
  ['c0-noren', 'ukiyo', 0.2, 8 - 0.05, 0, 0.12],
  ['c1-s0.9', 'ukiyo', -0.3, 8 - 0.95, 0.1, 0.05],
  ['c2-s1.9-lantern', 'ukiyo', -0.4, 8 - 1.88, -0.5, 0.3],
  ['c3-s2.35-push', 'ukiyo', 0.0, 8 - 2.3, 0.0, 0.02],
  ['c4-s3.8', 'ukiyo', -0.4, 8 - 3.8, -0.1, 0.05],
  ['c5-s4.7', 'ukiyo', 0.3, 8 - 4.7, 0.05, 0.05],
  ['c6-s5.7', 'ukiyo', -0.2, 8 - 5.7, 0.0, 0.05],
  ['c7-s6.8', 'ukiyo', 0.2, 8 - 6.8, 0.0, 0.05],
  ['c9-diag', 'ukiyo', -1.9, 8 - 0.95, -0.55, 0.1],
  ['cx-high', 'ukiyo', 0, 7.5, 0, 0, [0.0, 5.3, 7.9, 0, 3]],
  ['c8-back', 'ukiyo', 0.0, 8 - 6.6, Math.PI, 0.05],
  // Station A, the landing (Red Fuji).
  ['a1-station', 'ukiyo', 0, -2.5, 0, 0.06],
  ['a2-step-out', 'ukiyo', 0, -0.6, 0.05, 0.02],
  ['a3-scroll', 'ukiyo', -2.45, -4.05, 0.9, 0.02],
  ['a4-east-ferry', 'ukiyo', 1.5, -3.2, -1.25, -0.08],
  ['a5-west-pine', 'ukiyo', -1.5, -3.5, 1.15, 0.12],
  ['a6-back-to-gate', 'ukiyo', -0.6, -6.2, Math.PI + 0.1, 0.12],
  ['a7-gate-from-boardwalk', 'ukiyo', -10.7, -9, -2.3, 0.08],
  ['a8-basin', 'ukiyo', 2.6, -1.2, -1.9, -0.35],
  // Station W, the wave pier (the Great Wave), and the walk on.
  ['w0-boardwalk-to-wave', 'ukiyo', -10.7, -12, 0.15, 0.12],
  ['w1-station', 'ukiyo', -15, -20.5, 0.1, 0.2],
  ['w2-west-swell', 'ukiyo', -16, -19, 0.9, 0.12],
  ['w3-print-and-view', 'ukiyo', -14.6, -21.2, -0.45, 0.12],
  ['w6-print-from-boardwalk', 'ukiyo', -10.7, -16.5, 0.0, 0.05],
  ['a9-ferry', 'ukiyo', 3.4, -4.6, -1.75, -0.18],
  ['w4-walk-on', 'ukiyo', -10.7, -31, 0.25, 0.4],
  ['w5-wave-from-lagoon', 'ukiyo', -4.5, -12, 0.75, 0.15],
  // Station P, the plum island (Plum Park in Kameido), at dusk.
  ['p1-station', 'ukiyo', -10.2, -35.4, -1.35, 0.08],
  ['p2-under-the-dragon', 'ukiyo', -8.3, -37.7, -0.75, 0.35],
  ['p3-print-and-view', 'ukiyo', -10.4, -37.2, -0.5, 0.05],
  ['p4-grove-and-fence', 'ukiyo', -2.5, -38.6, -0.25, 0.08],
  ['p5-teahouse', 'ukiyo', -0.5, -39.5, -1.3, 0.05],
  ['p6-back-to-the-wave', 'ukiyo', -3, -39.4, 1.45, 0.22],
  ['p7-from-the-bridge', 'ukiyo', 4, -31, 0.35, 0.08],
  // Station B, the great bridge (Sudden Shower over Shin-Ohashi).
  ['b1-from-landing', 'ukiyo', 3.6, -4.5, 0.0, 0.05],
  ['b2-station', 'ukiyo', 4, -20, -Math.PI / 2, 0.02],
  ['b7-islands', 'ukiyo', 6.6, -18.8, -Math.PI / 2 - 0.05, 0.03],
  ['b3-crest-to-fuji', 'ukiyo', 4, -23.5, 0.05, 0.08],
  ['b4-umbrella', 'ukiyo', 5.2, -17, -1.2, 0.0],
  ['b5-crest-to-gate', 'ukiyo', 4.6, -25.5, 2.95, 0.03],
  ['b6-trestles-from-boardwalk', 'ukiyo', -9.8, -20, -1.5, 0.05],
  ['12-overview', 'ukiyo', 0, -2, 0, 0, [-3, 46, 10, -3, -21]],
  ['13-overview-low', 'ukiyo', 0, -2, 0, 0, [16, 9, 6, -2, -6]],
];

const { page, errors, close } = await openMuseum();
const only = process.env.ONLY?.split(',');
for (const [name, room, x, z, yaw, pitch, over] of VIEWS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  await page.evaluate(([room, x, z, yaw, pitch]) => window.__museum.teleportLocal(room, x, z, yaw, pitch), [room, x, z, yaw, pitch]);
  if (over) await page.evaluate((o) => window.__ukiyo.overview(...o), over);
  await page.waitForTimeout(Number(process.env.WAIT ?? 5000));
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  if (over) await page.evaluate(() => window.__ukiyo.off());
  console.log('shot', name);
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
