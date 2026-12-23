#!/usr/bin/env node
/**
 * Walks the whole way into the garden of light and back, with the keys, as a visitor does: across the
 * lobby, down the path, into the boat, through the mist, ashore; back into the boat, to the quay, and
 * into the lobby, looking left and right there. Prints each stage; stills go to outDir.
 * Usage: npm run build && node scripts/walk-harbour.mjs [outDir]    (TIME_SCALE=4 speeds up the boat)
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openMuseum } from './lib/headless.mjs';

const outDir = path.resolve(process.argv[2] ?? 'shots-walk-harbour');
await mkdir(outDir, { recursive: true });
const { page, errors, close } = await openMuseum({ viewport: { width: 320, height: 200 } });
const state = () =>
  page.evaluate(() => {
    const w = window.__museum.where();
    const f = window.__ferry.state();
    return { room: w.currentRoomId, shown: w.isolatedShown, garden: w.galleries.garden, x: +w.x.toFixed(2), z: +w.z.toFixed(2), eye: w.eye, phase: f.phase, leg: f.leg, s: f.s };
  });
let n = 0;
const shot = async (name) => {
  await page.screenshot({ path: path.join(outDir, `${String(n++).padStart(2, '0')}-${name}.png`), timeout: 120000 });
  console.log(name, JSON.stringify(await state()));
};
/** Holds a key until the state satisfies `done`. */
const until = async (key, done, seconds = 150) => {
  if (key) await page.keyboard.down(key);
  const t0 = Date.now();
  let s;
  while (!done((s = await state()))) {
    if (Date.now() - t0 > seconds * 1000) throw new Error(`stuck: ${JSON.stringify(s)}`);
    await page.waitForTimeout(200);
  }
  if (key) await page.keyboard.up(key);
};
const turn = (yaw) =>
  page.evaluate((y) => {
    const w = window.__museum.where();
    window.__museum.teleport(w.x, w.z, y, -0.03);
  }, yaw);

await page.evaluate((k) => window.__ferry.timeScale(k), Number(process.env.TIME_SCALE ?? 4));
await page.evaluate(() => window.__museum.teleport(-4, 0, Math.PI / 2, -0.03));
await shot('lobby');
await until('w', (s) => s.room === 'harbour' && s.x < -12);
await shot('path');
await until('w', (s) => s.phase !== 'moored');
await shot('aboard');
await until(null, (s) => s.leg === 'garden' || s.s > 7);
await shot('mist');
await until(null, (s) => s.leg === 'garden');
await shot('changed');
await until(null, (s) => s.phase === 'moored');
await shot('ashore');
await turn(Math.PI / 2 - 1.2);
await until('w', (s) => s.phase !== 'moored');
await shot('aboard-again');
await until(null, (s) => s.leg === 'harbour');
await shot('changed-back');
await until(null, (s) => s.phase === 'moored');
await shot('quay');
await until('w', (s) => s.room === 'lobby' && s.x > -6);
await shot('lobby-again');
await turn(0.4);
await page.waitForTimeout(1500);
await shot('lobby-left');
await turn(Math.PI + 0.3);
await page.waitForTimeout(1500);
await shot('lobby-right');
await turn(Math.PI / 2);
await page.waitForTimeout(1500);
await shot('lobby-back');
console.log(errors.length ? 'PAGE ERRORS:\n' + [...new Set(errors)].join('\n') : 'no page errors');
await close();
process.exit(0);
