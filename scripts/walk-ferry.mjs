#!/usr/bin/env node
/**
 * Rides the garden's boat both ways as a visitor would (board by stepping into it), checking each stage:
 * boarding, the crossing, being set ashore on the lawn facing the 1899 view, and the way back to the door.
 * Usage: npm run build && node scripts/walk-ferry.mjs
 */
import { openMuseum } from './lib/headless.mjs';

const { page, errors, close } = await openMuseum({ query: 'debug' });
await page.waitForTimeout(Number(process.env.WAIT ?? 20000));
// Headless frames come about once a second; the boat's clock runs faster to match (TIME_SCALE, default 15).
await page.evaluate((k) => window.__ferry.timeScale(k), Number(process.env.TIME_SCALE ?? 15));
const local = () =>
  page.evaluate(() => {
    const w = window.__museum.where();
    const f = window.__ferry.state();
    // World → garden-local (placement: (-11, 0), rotation π/2).
    const x = w.x + 11;
    const z = w.z;
    const c = Math.cos(Math.PI / 2);
    const s = Math.sin(Math.PI / 2);
    return { room: w.currentRoomId, inside: w.insideRoom, lx: +(x * c - z * s).toFixed(2), lz: +(x * s + z * c).toFixed(2), yaw: +(w.yaw - Math.PI / 2).toFixed(2), ...f, s: +f.s.toFixed(2), clear: +f.clear.toFixed(2) };
  });
let fail = 0;
const expect = (ok, msg) => {
  console.log(ok ? 'ok  ' : 'FAIL', msg);
  if (!ok) fail++;
};
async function ride(label, until, maxSec = 240) {
  const t0 = Date.now();
  let last = '';
  for (;;) {
    const st = await local();
    const line = `${st.phase} s=${st.s} clear=${st.clear} at (${st.lx}, ${st.lz}) yaw ${st.yaw} room ${st.room}`;
    if (st.phase !== last) console.log(`  [${label} ${((Date.now() - t0) / 1000).toFixed(0)}s] ${line}`);
    last = st.phase;
    if (until(st)) return st;
    if (Date.now() - t0 > maxSec * 1000) {
      console.log('  timeout', line);
      return st;
    }
    await page.waitForTimeout(500);
  }
}

// In through the door: on the landing, in the mist, the boat waiting.
await page.evaluate(() => window.__museum.teleportLocal('garden', 0.3, -1.2, -Math.PI / 2, 0));
await page.waitForTimeout(3000);
let st = await local();
expect(st.side === 'landing' && st.phase === 'moored' && st.clear === 0, `landing in mist: ${JSON.stringify(st)}`);
// Step into the boat.
await page.evaluate(() => window.__museum.teleportLocal('garden', 1.8, -1.2, -Math.PI / 2, 0));
st = await ride('in', (s) => s.phase === 'moored' && s.side === 'lawn');
expect(Math.hypot(st.lx - 0.1, st.lz + 5.1) < 0.05, `set ashore on the lawn at (${st.lx}, ${st.lz})`);
expect(Math.abs(st.yaw + 0.12) < 0.15, `facing the bridge (yaw ${st.yaw})`);
expect(st.room === 'garden' && st.inside, 'inside the garden');
// The walk is water: trying to walk back to the landing goes nowhere.
await page.keyboard.down('KeyS');
await page.waitForTimeout(4000);
await page.keyboard.up('KeyS');
st = await local();
expect(st.lz < -4.6, `cannot walk back over the old walk (z ${st.lz})`);
// Back: step to the lawn's edge by the boat.
await page.evaluate(() => window.__museum.teleportLocal('garden', 0.4, -4.75, Math.PI, 0));
st = await ride('out', (s) => s.phase === 'moored' && s.side === 'landing');
expect(Math.hypot(st.lx - 1.2, st.lz + 1.2) < 0.05, `back on the landing at (${st.lx}, ${st.lz})`);
expect(st.clear === 0, 'in the mist again');
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
console.log(fail ? `${fail} failed` : 'all ok');
process.exit(fail ? 1 : 0);
