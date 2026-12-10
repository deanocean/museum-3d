import * as THREE from 'three';
import { GARDEN } from '../../../content/rooms/garden';
import meta from '../../../content/generated/garden-light.json';
import type { VeilLook } from '../../ThresholdVeil';

/** The morning light: the sun the bake was lit by (meta.json), and the sky and haze round it. */
export const MORNING = {
  sunDir: new THREE.Vector3(...(meta.sun.dir as [number, number, number])).normalize(),
  sunColor: new THREE.Color(...(meta.sun.color as [number, number, number])),
  sunStrength: meta.sun.strength,
  zenith: new THREE.Color('#8fb0cf'),
  horizon: new THREE.Color('#efe3cb'),
  haze: '#e6dcc6',
  skyFill: '#c9d8e6',
  groundFill: '#4c5a36',
  fill: 1.1,
  // Morning mist with the garden's green already in it, so the way in is not a blank white wall.
  veil: { base: '#b7bfa4', mist: '#4f6446', stars: false } satisfies VeilLook,
};

/**
 * The garden's light, from morning to noon as the visitor walks: under the
 * wisteria pergola (GARDEN.noon.light) the low, warm, hazy morning gives way
 * to a high white sun, a deep blue sky with white clouds lying in the water,
 * and clearer, bluer air, as in the 1906 Water Lilies. Everything that draws
 * the garden's light (sky, water, sun, haze, fog, the painted shore and the
 * impressionist air) reads these shared objects, which are changed in place.
 */
export const NOON = {
  sunDir: new THREE.Vector3(...(meta.noonSun.dir as [number, number, number])).normalize(),
  sunColor: new THREE.Color(...(meta.noonSun.color as [number, number, number])),
  sunStrength: meta.noonSun.strength,
  zenith: new THREE.Color('#5a8cc8'),
  horizon: new THREE.Color('#dde5ec'),
  haze: new THREE.Color('#dcdbe0'),
  skyFill: new THREE.Color('#d8def0'),
  // Shade lifted toward violet, as Monet paints it in full sun.
  groundFill: new THREE.Color('#615a72'),
  fill: 1.2,
  clouds: 1,
  /** What the impressionist air draws distance into. */
  air: new THREE.Color('#ddd8e6'),
  /** The pond's own colour under the mirror, and the tint over what it mirrors. */
  deep: new THREE.Color('#3c4a6e'),
  tint: new THREE.Color(0.8, 0.84, 1.02),
  fogDensity: 0.014,
};

const M = {
  haze: new THREE.Color(MORNING.haze),
  skyFill: new THREE.Color(MORNING.skyFill),
  groundFill: new THREE.Color(MORNING.groundFill),
  air: new THREE.Color('#d8dcbc'),
  deep: new THREE.Color('#3b4a34'),
  tint: new THREE.Color(0.72, 0.86, 0.66).lerp(new THREE.Color(1, 1, 1), 0.45),
  fogDensity: 0.018,
  clouds: 0,
};

export const DAY = {
  /** 0 morning … 1 noon. */
  t: 0,
  sunDir: MORNING.sunDir.clone(),
  sunColor: MORNING.sunColor.clone(),
  sunStrength: MORNING.sunStrength,
  zenith: MORNING.zenith.clone(),
  horizon: MORNING.horizon.clone(),
  haze: M.haze.clone(),
  skyFill: M.skyFill.clone(),
  groundFill: M.groundFill.clone(),
  fill: MORNING.fill,
  clouds: M.clouds,
  air: M.air.clone(),
  deep: M.deep.clone(),
  tint: M.tint.clone(),
};

/** The garden's fog, read by Atmosphere every frame (themes/index.ts). */
export const GARDEN_FOG = { color: MORNING.haze, density: M.fogDensity };

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Sets the light for a visitor at room-local x (the walk runs east, from morning into noon). */
export function setDaylight(x: number) {
  const { from, to } = GARDEN.noon.light;
  const t = smooth(from, to, x);
  if (t === DAY.t) return;
  DAY.t = t;
  DAY.sunDir.copy(MORNING.sunDir).lerp(NOON.sunDir, t).normalize();
  DAY.sunColor.copy(MORNING.sunColor).lerp(NOON.sunColor, t);
  DAY.sunStrength = THREE.MathUtils.lerp(MORNING.sunStrength, NOON.sunStrength, t);
  DAY.zenith.copy(MORNING.zenith).lerp(NOON.zenith, t);
  DAY.horizon.copy(MORNING.horizon).lerp(NOON.horizon, t);
  DAY.haze.copy(M.haze).lerp(NOON.haze, t);
  DAY.skyFill.copy(M.skyFill).lerp(NOON.skyFill, t);
  DAY.groundFill.copy(M.groundFill).lerp(NOON.groundFill, t);
  DAY.fill = THREE.MathUtils.lerp(MORNING.fill, NOON.fill, t);
  DAY.clouds = THREE.MathUtils.lerp(M.clouds, NOON.clouds, t);
  DAY.air.copy(M.air).lerp(NOON.air, t);
  DAY.deep.copy(M.deep).lerp(NOON.deep, t);
  DAY.tint.copy(M.tint).lerp(NOON.tint, t);
  GARDEN_FOG.color = `#${DAY.haze.getHexString()}`;
  GARDEN_FOG.density = THREE.MathUtils.lerp(M.fogDensity, NOON.fogDensity, t);
}
