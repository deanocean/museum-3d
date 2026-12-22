import * as THREE from 'three';
import { STATIONS } from '../../../content/rooms/ukiyo';
import type { Vec2 } from '../../../content/types';

/**
 * The world's look right now, blended from the stations nearest the visitor
 * (each print has its own hour and weather). Mutated every frame by the
 * theme; the sky, sea and Fuji read it as uniforms.
 */
export const LOOK = {
  top: new THREE.Color(STATIONS[0].look.sky[0]),
  mid: new THREE.Color(STATIONS[0].look.sky[1]),
  horizon: new THREE.Color(STATIONS[0].look.sky[2]),
  clouds: { value: STATIONS[0].look.clouds },
  fujiScale: STATIONS[0].look.fuji.scale,
  fujiRed: { value: STATIONS[0].look.fuji.red },
  seaNear: new THREE.Color(STATIONS[0].look.sea[0]),
  seaFar: new THREE.Color(STATIONS[0].look.sea[1]),
  storm: { value: STATIONS[0].look.storm },
  mist: { value: STATIONS[0].look.mist ?? 0 },
};

/** How near the wave pier's great rollers one is, 0..1 (heard, not seen). */
export const SURF = { value: 0 };

/** Fog follows the stations too (read by Atmosphere). */
export const UKIYO_FOG = { color: '#e3ebe1', density: 0.006 };

const acc = {
  top: new THREE.Color(),
  mid: new THREE.Color(),
  horizon: new THREE.Color(),
  seaNear: new THREE.Color(),
  seaFar: new THREE.Color(),
};
const COLORS = ['top', 'mid', 'horizon', 'seaNear', 'seaFar'] as const;
const c = new THREE.Color();

/** Ease the look toward the stations' blend at `at` (room-local); k = 1 snaps. */
export function blendLook(at: Vec2, k: number) {
  let sum = 0;
  let clouds = 0;
  let scale = 0;
  let red = 0;
  let surf = 0;
  let storm = 0;
  let mist = 0;
  for (const k of COLORS) acc[k].setRGB(0, 0, 0);
  for (const s of STATIONS) {
    // Distance to the station's ground: on it, its look holds (at the bridge's foot the island keeps its dusk).
    const [x0, z0, x1, z1] = s.ground;
    const d = Math.hypot(Math.max(x0 - at[0], 0, at[0] - x1), Math.max(z0 - at[1], 0, at[1] - z1));
    const w = Math.exp(-Math.pow(d / 4, 2)) + 1e-6;
    sum += w;
    if (s.id === 'W') surf = w;
    acc.top.add(c.set(s.look.sky[0]).multiplyScalar(w));
    acc.mid.add(c.set(s.look.sky[1]).multiplyScalar(w));
    acc.horizon.add(c.set(s.look.sky[2]).multiplyScalar(w));
    acc.seaNear.add(c.set(s.look.sea[0]).multiplyScalar(w));
    acc.seaFar.add(c.set(s.look.sea[1]).multiplyScalar(w));
    storm += s.look.storm * w;
    mist += (s.look.mist ?? 0) * w;
    clouds += s.look.clouds * w;
    scale += s.look.fuji.scale * w;
    red += s.look.fuji.red * w;
  }
  const inv = 1 / sum;
  for (const key of COLORS) LOOK[key].lerp(acc[key].multiplyScalar(inv), k);
  LOOK.storm.value += (storm * inv - LOOK.storm.value) * k;
  LOOK.mist.value += (mist * inv - LOOK.mist.value) * k;
  LOOK.clouds.value += (clouds * inv - LOOK.clouds.value) * k;
  LOOK.fujiScale += (scale * inv - LOOK.fujiScale) * k;
  LOOK.fujiRed.value += (red * inv - LOOK.fujiRed.value) * k;
  SURF.value += (surf * inv - SURF.value) * k;
  UKIYO_FOG.color = `#${LOOK.horizon.getHexString()}`;
}
