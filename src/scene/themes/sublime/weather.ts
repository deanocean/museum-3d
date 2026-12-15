import * as THREE from 'three';
import type { Vec2 } from '../../../content/types';
import type { VeilLook } from '../../ThresholdVeil';

/**
 * The summit's weather. Each painting brings its own sky, and the sky the
 * visitor sees is a blend of the three, weighted by how near each work's
 * rock they stand: Turner's sunset by the doorway and the west outcrop,
 * Géricault's storm on the east outcrop, Friedrich's clear morning on top.
 *
 * One mutable `WEATHER` is rewritten every frame by the theme and read by
 * the sky, the cloud sea, the lights, the fog and the sound.
 */
export interface WeatherPreset {
  zenith: string;
  horizon: string;
  /** Sun direction in the room's local frame: azimuth from −z toward +x, altitude, degrees. */
  sun: { az: number; alt: number };
  sunColor: string;
  /** How much of the sky the sun lights up around itself. */
  sunGlow: number;
  /** Cloud cover in the sky, 0 clear … 1 overcast. */
  cover: number;
  cloudLit: string;
  cloudShade: string;
  seaLit: string;
  seaShade: string;
  /** How fast and rough the cloud sea churns, 0 still … 1 storm. */
  churn: number;
  fog: string;
  fogDensity: number;
  /** Directional sunlight and sky fill on the rock. */
  light: number;
  fill: number;
  /** 0 … 1: lightning, thunder, gale. */
  storm: number;
}

export const PRESETS = {
  // Turner: the sun going down in fire behind the ghost of a ship, a cool blue sky on the other side.
  sunset: {
    zenith: '#5f7fa6',
    horizon: '#f0a653',
    sun: { az: -100, alt: 2.5 },
    sunColor: '#ffb04a',
    sunGlow: 1.6,
    cover: 0.42,
    cloudLit: '#ffc77a',
    cloudShade: '#6e4a4c',
    seaLit: '#ffd59a',
    seaShade: '#7d6270',
    churn: 0.15,
    fog: '#e3a873',
    fogDensity: 0.016,
    light: 2.4,
    fill: 0.55,
    storm: 0,
  },
  // Géricault: a low, bruised sky, the sea of cloud heaving like the swell under the raft.
  storm: {
    zenith: '#17191b',
    horizon: '#4b4a40',
    sun: { az: 60, alt: 35 },
    sunColor: '#8e8c7c',
    sunGlow: 0.2,
    cover: 0.97,
    cloudLit: '#57554c',
    cloudShade: '#121312',
    seaLit: '#4d4f4b',
    seaShade: '#0e1012',
    churn: 1,
    fog: '#33342f',
    fogDensity: 0.034,
    light: 0.5,
    fill: 0.35,
    storm: 1,
  },
  // Friedrich: morning, the fog lying white and still below, far ridges standing out of it.
  dawn: {
    zenith: '#a9c4da',
    horizon: '#f1ece2',
    sun: { az: 35, alt: 11 },
    sunColor: '#fff1d6',
    sunGlow: 1.3,
    cover: 0.14,
    cloudLit: '#ffffff',
    cloudShade: '#b4bfcc',
    seaLit: '#fbf8f2',
    seaShade: '#9eabbd',
    churn: 0.1,
    fog: '#d8e0e8',
    fogDensity: 0.018,
    light: 2.4,
    fill: 0.75,
    storm: 0,
  },
} satisfies Record<string, WeatherPreset>;

export type WeatherId = keyof typeof PRESETS;

/** Where each weather holds, in local plan coordinates: the nearer the visitor to one of these, the more of it. */
export const WEATHER_ANCHORS: Record<WeatherId, readonly Vec2[]> = {
  sunset: [
    [0, -2],
    [-4.5, -12],
  ],
  storm: [[5.5, -20]],
  dawn: [[0, -32.5]],
};
/** Metres over which one weather gives way to the next. */
const SPREAD = 4.2;

function sunVector(az: number, alt: number, out: THREE.Vector3) {
  const a = THREE.MathUtils.degToRad(az);
  const e = THREE.MathUtils.degToRad(alt);
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

interface Mixed {
  zenith: THREE.Color;
  horizon: THREE.Color;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunGlow: number;
  cover: number;
  cloudLit: THREE.Color;
  cloudShade: THREE.Color;
  seaLit: THREE.Color;
  seaShade: THREE.Color;
  churn: number;
  fog: THREE.Color;
  fogDensity: number;
  light: number;
  fill: number;
  storm: number;
  /** Lightning, 0 … 1, set by the theme. */
  flash: number;
}

const COLOR_KEYS = ['zenith', 'horizon', 'sunColor', 'cloudLit', 'cloudShade', 'seaLit', 'seaShade', 'fog'] as const;
const NUMBER_KEYS = ['sunGlow', 'cover', 'churn', 'fogDensity', 'light', 'fill', 'storm'] as const;

const parsed = Object.fromEntries(
  Object.entries(PRESETS).map(([id, p]) => [
    id,
    {
      ...Object.fromEntries(COLOR_KEYS.map((k) => [k, new THREE.Color(p[k])])),
      ...Object.fromEntries(NUMBER_KEYS.map((k) => [k, p[k]])),
      sunDir: sunVector(p.sun.az, p.sun.alt, new THREE.Vector3()),
    },
  ]),
) as Record<WeatherId, Omit<Mixed, 'flash'>>;

export const WEATHER: Mixed = {
  ...Object.fromEntries(COLOR_KEYS.map((k) => [k, parsed.sunset[k].clone()])),
  ...Object.fromEntries(NUMBER_KEYS.map((k) => [k, parsed.sunset[k]])),
  sunDir: parsed.sunset.sunDir.clone(),
  flash: 0,
} as Mixed;

/**
 * The theme's fog, read by Atmosphere every frame; its colour and density
 * follow the weather (Atmosphere eases toward them).
 */
export const SUBLIME_FOG = { color: '#e3a873', density: 0.011 };

const weights: Record<WeatherId, number> = { sunset: 1, storm: 0, dawn: 0 };

/** Target weights for a visitor standing at `at` (local plan). */
export function weightsAt(at: Vec2): Record<WeatherId, number> {
  let sum = 0;
  const w = {} as Record<WeatherId, number>;
  for (const id of Object.keys(WEATHER_ANCHORS) as WeatherId[]) {
    const d = Math.min(...WEATHER_ANCHORS[id].map(([x, z]) => Math.hypot(at[0] - x, at[1] - z)));
    w[id] = Math.exp(-((d / SPREAD) ** 2)) + 1e-4;
    sum += w[id];
  }
  for (const id of Object.keys(w) as WeatherId[]) w[id] /= sum;
  return w;
}

/** Eases the current weather toward the blend for `at`; `rate` per second. */
export function stepWeather(at: Vec2, delta: number, rate = 0.9) {
  const target = weightsAt(at);
  const k = 1 - Math.exp(-delta * rate);
  for (const id of Object.keys(weights) as WeatherId[]) weights[id] += (target[id] - weights[id]) * k;
  const ids = Object.keys(weights) as WeatherId[];
  for (const key of COLOR_KEYS) {
    const c = WEATHER[key].setRGB(0, 0, 0);
    for (const id of ids) {
      c.r += parsed[id][key].r * weights[id];
      c.g += parsed[id][key].g * weights[id];
      c.b += parsed[id][key].b * weights[id];
    }
  }
  for (const key of NUMBER_KEYS) WEATHER[key] = ids.reduce((s, id) => s + parsed[id][key] * weights[id], 0);
  WEATHER.sunDir.set(0, 0, 0);
  for (const id of ids) WEATHER.sunDir.addScaledVector(parsed[id].sunDir, weights[id]);
  WEATHER.sunDir.normalize();
  SUBLIME_FOG.color = `#${WEATHER.fog.getHexString()}`;
  SUBLIME_FOG.density = WEATHER.fogDensity;
}

/** Jumps straight to the blend for `at` (first frame). */
export function settleWeather(at: Vec2) {
  for (const id of Object.keys(weights) as WeatherId[]) weights[id] = weightsAt(at)[id];
  stepWeather(at, 0);
}

/** The threshold is cloud: one walks in through pale, warm, starless mist (and fades out into it). */
export const SUMMIT_VEIL: VeilLook = { base: '#cbbba8', mist: '#3a3226', stars: false };

/**
 * A strike of lightning, written by the theme when one falls: `seed` changes
 * with every strike, `az` is its direction from the visitor (local, 0 = −z,
 * toward +x), `dist` how far off it falls, metres.
 */
export const BOLT = { seed: 0, az: 0, dist: 40, dir: new THREE.Vector3(0, 0.3, -1).normalize() };

/** Starts a new strike toward azimuth `az` (degrees), `dist` metres off. */
export function strike(az: number, dist: number) {
  BOLT.seed = Math.floor(Math.random() * 1e9);
  BOLT.az = az;
  BOLT.dist = dist;
  const a = THREE.MathUtils.degToRad(az);
  BOLT.dir.set(Math.sin(a), 0.45, -Math.cos(a)).normalize();
}

