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
};

/** Fog follows the stations too (read by Atmosphere). */
export const UKIYO_FOG = { color: '#e3ebe1', density: 0.006 };

const acc = { top: new THREE.Color(), mid: new THREE.Color(), horizon: new THREE.Color() };
const c = new THREE.Color();

/** Ease the look toward the stations' blend at `at` (room-local); k = 1 snaps. */
export function blendLook(at: Vec2, k: number) {
  let sum = 0;
  let clouds = 0;
  let scale = 0;
  let red = 0;
  acc.top.setRGB(0, 0, 0);
  acc.mid.setRGB(0, 0, 0);
  acc.horizon.setRGB(0, 0, 0);
  for (const s of STATIONS) {
    const d = Math.hypot(at[0] - s.at[0], at[1] - s.at[1]);
    // Sharp enough that each station holds its own look for some metres round it.
    const w = Math.exp(-Math.pow(d / 6, 2)) + 1e-6;
    sum += w;
    acc.top.add(c.set(s.look.sky[0]).multiplyScalar(w));
    acc.mid.add(c.set(s.look.sky[1]).multiplyScalar(w));
    acc.horizon.add(c.set(s.look.sky[2]).multiplyScalar(w));
    clouds += s.look.clouds * w;
    scale += s.look.fuji.scale * w;
    red += s.look.fuji.red * w;
  }
  const inv = 1 / sum;
  LOOK.top.lerp(acc.top.multiplyScalar(inv), k);
  LOOK.mid.lerp(acc.mid.multiplyScalar(inv), k);
  LOOK.horizon.lerp(acc.horizon.multiplyScalar(inv), k);
  LOOK.clouds.value += (clouds * inv - LOOK.clouds.value) * k;
  LOOK.fujiScale += (scale * inv - LOOK.fujiScale) * k;
  LOOK.fujiRed.value += (red * inv - LOOK.fujiRed.value) * k;
  UKIYO_FOG.color = `#${LOOK.horizon.getHexString()}`;
}
