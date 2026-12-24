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
  horizon: new THREE.Color('#e2e6d2'),
  haze: '#d9dfc8',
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
  air: new THREE.Color('#cdd8bc'),
  deep: new THREE.Color('#3b4a34'),
  tint: new THREE.Color(0.72, 0.86, 0.66).lerp(new THREE.Color(1, 1, 1), 0.45),
  fogDensity: 0.014,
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

/** The garden's fog, read by Atmosphere every frame (themes/index.ts); `ease` lets it follow the mist closely. */
export const GARDEN_FOG = { color: MORNING.haze, density: M.fogDensity, ease: 8 };

/**
 * The mist the visitor is carried through on the way in (harbour/Ferry.tsx), as one
 * number, `clear`: 0 is the thick mist of the channel, 1 the garden as it is.
 * In between, things come back in the order a painter would lay them in:
 * the willows first as soft masses of colour, then the water turning from
 * grey to a clear, lit blue-green, then the lilies opening one by one
 * (`lilies`), and last the sun breaking through (`sun`).
 */
export const MIST = {
  clear: 1,
  /** How far the lilies have opened, 0..1 (each pad at its own moment). */
  lilies: 1,
  /** How much of the sun is through, 0..1. */
  sun: 1,
  /** The channel's thick mist, 0..1, on top of `clear`: a few metres' sight. */
  thick: 0,
  /** The heart of it, where the boat passes from the harbour's world into this one: 1 shows nothing beyond arm's reach. */
  white: 0,
  /** How much of the harbour's dawn is still in the mist, 0..1: the boat brings its blue along, and it warms on the way. */
  dawn: 0,
};

/** The colours the mist passes through: the door's own pearl-green, then a gold where the sun first shows through it. */
const MIST_GREY = new THREE.Color(MORNING.veil.base).lerp(new THREE.Color('#c9cdbb'), 0.35);
const MIST_GOLD = new THREE.Color('#efe4c2');
/** The thick of it, in the channel: nearly white, a breath of green. */
const MIST_WHITE = new THREE.Color('#e4e8dc');
/** The pond under the mist, and the lit blue-green it turns as the mist lifts. */
const WATER_GREY = new THREE.Color('#7d8478');
const WATER_LIT = new THREE.Color('#3f7f76');
const MIST_FOG = 0.16;
/** The sun's colour as it first breaks through the mist. */
const BURST = new THREE.Color(1.0, 0.78, 0.5);

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const _c = new THREE.Color();
let lastX = NaN;
let lastClear = NaN;
let lastThick = NaN;
let lastWhite = NaN;
let lastDawn = NaN;
/** The mist at the harbour (harbour/air.ts DAWN), as seen here. */
const DAWN_BLUE = new THREE.Color().setRGB(0.27, 0.36, 0.395);

/**
 * Sets the light for a visitor at room-local x (the walk runs east, from
 * morning into noon), seen through mist of clearness `clear` (MIST).
 */
export function setDaylight(x: number, clear = 1, thick = 0) {
  const { from, to } = GARDEN.noon.light;
  const t = smooth(from, to, x);
  if (t === DAY.t && x === lastX && clear === lastClear && thick === lastThick && MIST.white === lastWhite && MIST.dawn === lastDawn) return;
  lastX = x;
  lastClear = clear;
  lastThick = thick;
  lastWhite = MIST.white;
  lastDawn = MIST.dawn;
  MIST.thick = thick;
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
  let density = THREE.MathUtils.lerp(M.fogDensity, NOON.fogDensity, t);

  MIST.clear = clear;
  MIST.lilies = smooth(0.42, 0.86, clear);
  MIST.sun = smooth(0.52, 0.9, clear);
  if (clear < 1) {
    const mist = 1 - clear;
    // Thick at first (a few metres' sight), thinning fast at first, so the far willows come back early as colour.
    density = density * Math.pow(MIST_FOG / density, Math.pow(mist, 1.6));
    // In the channel the mist closes right in, whiter: the boat, the reeds at its sides, and nothing else.
    density *= 1 + 1.6 * thick;
    density = THREE.MathUtils.lerp(density, 1.3, MIST.white * MIST.white);
    // The mist's colour: pearl-green, warming to gold as the sun gets into it, then the morning's own haze.
    const gold = smooth(0.35, 0.7, clear) * (1 - smooth(0.8, 1, clear));
    _c.copy(MIST_GREY).lerp(MIST_GOLD, gold).lerp(MIST_WHITE, thick * 0.5).lerp(DAWN_BLUE, MIST.dawn);
    DAY.haze.lerp(_c, smooth(0.0, 0.85, mist));
    DAY.air.lerp(_c, smooth(0.1, 0.9, mist));
    // The sky is the mist, the sun a pale disc in it before it breaks through.
    DAY.zenith.lerp(_c, smooth(0.05, 0.75, mist));
    DAY.horizon.lerp(_c, smooth(0.0, 0.6, mist));
    DAY.sunColor.multiplyScalar(0.3 + 0.7 * MIST.sun);
    DAY.sunStrength *= 0.4 + 0.6 * MIST.sun;
    // The moment the sun breaks through: for a few seconds its light is warmer and stronger than the day's own.
    const burst = Math.sin(Math.PI * smooth(0.55, 1.0, clear));
    DAY.sunColor.lerp(BURST, burst * 0.45).multiplyScalar(1 + burst * 0.5);
    DAY.sunStrength *= 1 + burst * 0.6;
    // Mist is bright: it scatters the light all round, so shade is lifted and nothing goes dark in it.
    DAY.fill *= 1.35 - 0.35 * MIST.sun;
    DAY.skyFill.lerp(_c, mist * 0.6);
    DAY.groundFill.lerp(_c, mist * 0.45);
    // The water: grey under the mist, a lit blue-green as it lifts, then its own colour.
    const lit = smooth(0.3, 0.65, clear) * (1 - smooth(0.85, 1, clear));
    DAY.deep.lerp(WATER_LIT, lit * 0.8).lerp(WATER_GREY, 1 - smooth(0.25, 0.6, clear));
    DAY.tint.lerp(_c.setRGB(0.78, 0.92, 0.88), lit * 0.5).lerp(_c.setRGB(0.95, 0.96, 0.93), (1 - smooth(0.25, 0.6, clear)) * 0.6);
  }
  GARDEN_FOG.color = `#${DAY.haze.getHexString()}`;
  GARDEN_FOG.density = density;
}
