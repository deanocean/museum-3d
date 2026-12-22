import * as THREE from 'three';

/**
 * The open sea's rollers, as Hokusai cuts them: long back, hollow front, the crest thrown forward.
 * They come in from the west-north-west, out beyond the wave pier: six metres and more on the open
 * water, dying down as they near the boardwalk; the river side, east of the bridge, stays smooth.
 *
 * The same field twice: in GLSL for the sea, in JS for the boats
 * that ride it. Change both together. Everything is in room-local metres.
 */

/**
 * The boats' insides, kept dry: for each, room-local x and z, heading, and its floor's height, then its
 * pitch (models.tsx sets them); no sea is drawn within the planks above the floor.
 */
export const HULLS = { value: [new THREE.Vector4(0, 0, 0, 99), new THREE.Vector4(0, 0, 0, 99)] };
export const HULL_PITCH = { value: [0, 0] };

/** The sea's clock (seconds), shared by the rollers, their spray and the boats riding them. */
export const SEA_CLOCK = { t: 0 };

const LAMBDA = 27; // metres from crest to crest
const RATE = 0.105; // crests passing a point per second
const CREST = 0.6; // where in a wave its crest stands (0 the trough behind, 1 the trough ahead)
const HEIGHT = 7.5; // metres, at full size
const DIR: readonly [number, number] = [0.9326, 0.361]; // travelling east-south-east, toward the walk

export const swellGlsl = /* glsl */ `
  const vec2 SW_DIR = vec2(${DIR[0]}, ${DIR[1]});
  float swHash(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float swNoise1(float x) { float i = floor(x), f = fract(x); return mix(swHash(i), swHash(i + 1.0), f * f * (3.0 - 2.0 * f)); }

  // Room to grow: 0 round the walk, 1 out at sea.
  float swOpen(vec2 p) {
    float d = length((p - vec2(-3.0, -23.0)) * vec2(1.0, 0.8));
    // Quite flat by the time it passes the landing, where the ferry lies moored (its floor is 10 cm above the water).
    float river = 1.0 - 0.99 * smoothstep(-6.0, 5.5, p.x);
    // Low behind the plum island, so no crest stands over the garden at the mountain's foot.
    float lee = 1.0 - 0.85 * smoothstep(-24.0, -13.0, p.x) * smoothstep(40.0, 50.0, -p.y);
    return smoothstep(13.0, 44.0, d) * river * lee;
  }

  // Which wave p is on (x), where on it (y: 0..1, crest at CREST), its height here (z), metres along its crest (w).
  vec4 swWave(vec2 p, float t) {
    float along = dot(p, vec2(-SW_DIR.y, SW_DIR.x));
    float U = dot(p, SW_DIR) / ${LAMBDA.toFixed(1)} - t * ${RATE} + 0.7 * swNoise1(along * 0.03);
    float id = floor(U);
    // Not one long wall: each roller heaps up here and there into a great wave, and sinks between.
    float runs = 0.1 + 0.9 * smoothstep(0.3, 0.78, swNoise1(along * 0.062 + swHash(id) * 57.0));
    // And every one of them rears up somewhere before the wave pier, so its print is always there to see.
    float off = (along + 13.0 + 16.0 * (swHash(id + 0.5) - 0.5)) / 12.0;
    runs = max(runs, exp(-off * off));
    return vec4(id, U - id, ${HEIGHT.toFixed(1)} * swOpen(p) * runs, along);
  }

  // The wave's profile at u: 1 at the crest, 0 in the troughs.
  float swProfile(float u) {
    float s = u < ${CREST} ? u / ${CREST} : (1.0 - u) / ${(1 - CREST).toFixed(2)};
    // Rounded over at the very top: a knife edge falls between the sea's vertices and comes out as teeth.
    float d = 1.0 - (u < ${CREST} ? pow(max(s, 0.0), 1.9) : pow(max(s, 0.0), 2.3));
    return 1.0 - (sqrt(d * d + 0.0064) - 0.08) / 0.9232;
  }

  // Displacement (x, height, z) of the still sea at p.
  vec3 swell(vec2 p, float t) {
    vec4 w = swWave(p, t);
    float h = swProfile(w.y);
    // The crest runs ahead of its foot, the more the bigger the wave.
    float lean = max(w.z - 1.2, 0.0) * 1.0 * pow(h, 3.0);
    float chop = 0.12 * swOpen(p) * sin(dot(p, vec2(0.707, -0.707)) * 0.7 - t * 1.5);
    return vec3(SW_DIR.x * lean, w.z * h + chop, SW_DIR.y * lean);
  }
`;

const fr = (x: number) => x - Math.floor(x);
function hash(p: number): number {
  p = fr(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fr(p);
}
function noise1(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  return hash(i) + (hash(i + 1) - hash(i)) * f * f * (3 - 2 * f);
}
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** The water's height (metres above the still sea) at room-local (x, z). The crests' lean is left out: boats keep to the small water. */
export function swellAt(x: number, z: number, t = SEA_CLOCK.t): number {
  const d = Math.hypot(x + 3, (z + 23) * 0.8);
  const open = smooth(13, 44, d) * (1 - 0.99 * smooth(-6, 5.5, x)) * (1 - 0.85 * smooth(-24, -13, x) * smooth(40, 50, -z));
  const along = x * -DIR[1] + z * DIR[0];
  const U = (x * DIR[0] + z * DIR[1]) / LAMBDA - t * RATE + 0.7 * noise1(along * 0.03);
  const id = Math.floor(U);
  const u = U - id;
  const off = (along + 13 + 16 * (hash(id + 0.5) - 0.5)) / 12;
  const runs = Math.max(0.1 + 0.9 * smooth(0.3, 0.78, noise1(along * 0.062 + hash(id) * 57)), Math.exp(-off * off));
  const a = HEIGHT * open * runs;
  const dip = 1 - (u < CREST ? Math.pow(u / CREST, 1.9) : Math.pow((1 - u) / (1 - CREST), 2.3));
  const h = 1 - (Math.sqrt(dip * dip + 0.0064) - 0.08) / 0.9232;
  return a * h + 0.12 * open * Math.sin((x - z) * 0.707 * 0.7 - t * 1.5);
}
