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
    // World → garden-local (placement: (-27, 0), rotation π/2).
    const x = w.x + 27;
    const z = w.z;
    const c = Math.cos(Math.PI / 2);
    const s = Math.sin(Math.PI / 2);
    return { room: w.currentRoomId, inside: w.insideRoom, lx: +(x * c - z * s).toFixed(2), lz: +(x * s + z * c).toFixed(2), yaw: +(w.yaw - Math.PI / 2).toFixed(2), ...f, s: +f.s.toFixed(2), clear: +f.clear.toFixed(2) };
  });
let fail = 0;
let st;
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

// In through the door: down the steps to the quay, in the mist, the boat waiting.
const eyeAt = async (x, z) => {
  await page.evaluate(([x, z]) => window.__museum.teleportLocal('garden', x, z, 0, 0), [x, z]);
  // The eye eases onto a new ground height over a few frames (headless frames are slow): wait till it settles.
  let last = NaN;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(1500);
    const eye = (await page.evaluate(() => window.__museum.where())).eye;
    if (Math.abs(eye - last) < 0.003) return eye;
    last = eye;
  }
  return last;
};
const eyes = [await eyeAt(0, 15.6), await eyeAt(0, 14.5), await eyeAt(0, 12.8)];
console.log('  eye on the terrace, halfway down, on the quay:', eyes.join(', '));
expect(Math.abs(eyes[0] - 1.65) < 0.05 && Math.abs(eyes[1] - 1.35) < 0.08 && Math.abs(eyes[2] - 1.05) < 0.05, 'the steps go down 0.6 m from the lobby floor to the quay');
st = await local();
expect(st.side === 'landing' && st.phase === 'moored' && st.clear === 0, `on the quay in the mist: ${JSON.stringify(st)}`);
if (process.env.STEPS_ONLY) {
  await close();
  console.log(fail ? `${fail} failed` : 'all ok');
  process.exit(fail ? 1 : 0);
}
// Through the arch into the boat.
await page.evaluate(() => window.__museum.teleportLocal('garden', 0, 11.75, 0, 0));
st = await ride('in', (s) => s.phase === 'moored' && s.side === 'lawn');
expect(Math.hypot(st.lx + 2.35, st.lz + 0.95) < 0.05, `set ashore on the jetty at (${st.lx}, ${st.lz})`);
expect(Math.abs(st.yaw - 0.1) < 0.15, `facing canvas and bridge (yaw ${st.yaw})`);
expect(st.room === 'garden' && st.inside, 'inside the garden');
// The channel is water: walking off the jetty's south side goes nowhere.
await page.evaluate(() => window.__museum.teleportLocal('garden', -2.6, -1.0, Math.PI, 0));
await page.waitForTimeout(800);
await page.keyboard.down('KeyW');
await page.waitForTimeout(3000);
await page.keyboard.up('KeyW');
st = await local();
expect(st.lz < -0.5, `cannot walk off the jetty into the water (z ${st.lz})`);
// Back: through the jetty's arch, beside the boat.
await page.evaluate(() => window.__museum.teleportLocal('garden', -1.75, -1.5, -Math.PI / 2, 0));
st = await ride('out', (s) => s.phase === 'moored' && s.side === 'landing');
expect(Math.hypot(st.lx, st.lz - 12.7) < 0.05, `back on the quay at (${st.lx}, ${st.lz})`);
expect(st.clear === 0, 'in the mist again');
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
console.log(fail ? `${fail} failed` : 'all ok');
process.exit(fail ? 1 : 0);
