import { DAY, MIST } from '../themes/garden/daylight';
import { WORLD } from '../../world/world';
import { useFrame, useThree } from '@react-three/fiber';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { forwardRef, useImperativeHandle, useMemo } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../../state/store';

/**
 * Turns the garden of light toward an impressionist canvas: the air itself
 * is painted, so the far shore can be a few soft masses instead of a
 * hundred modelled trees.
 *
 *  - Brushwork: each pixel is smeared along a short stroke whose direction
 *    drifts slowly across the screen, so leaves and water break into dabs.
 *    Strokes grow longer with distance; near things stay legible.
 *    Kept short on purpose: a wider blur read as short sight, not as paint.
 *  - Air: distance draws colour toward a warm pearl haze (aerial perspective).
 *  - Colour: shadows turn blue-violet, lights warm, mid-tones a little richer;
 *    each dab is nudged in hue so flat areas read as broken colour.
 *
 * `uStrength` (0..1) blends all of it; on only in the garden.
 * Guarded arithmetic throughout: a NaN here would be spread by the bloom.
 */
const fragment = /* glsl */ `
uniform float uStrength;
uniform float uScale;
uniform vec3 uHaze;
uniform float uMist;
uniform float uTime;
uniform vec3 uSun; // the sun's place on screen (ndc x, y) and how much of it is in view
uniform vec3 uSunGlow;
uniform float uBurst; // the moment the sun breaks through the lifting mist, 0..1..0

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
vec3 tap(vec2 uv) {
  vec3 c = texture2D(inputBuffer, uv).rgb;
  return c / (1.0 + c); // compress highlights so the sun patches do not swamp the strokes
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  float s = clamp(uStrength, 0.0, 1.0);
  if (s <= 0.001) { outputColor = inputColor; return; }

  float dist = -getViewZ(depth);
  bool sky = depth >= 0.9999;
  float far = smoothstep(4.0, 30.0, dist);
  // Within arm's reach (the painting on its easel, the rail under the hand) the image is left as it is; the brush takes over from a few steps away.
  float reach = smoothstep(2.2, 6.0, dist);
  float b = s * reach;
  vec2 px = uv / texelSize;

  // Stroke direction: a slow field over the screen; on the water and the ground (lower half) strokes lie flatter.
  float n = vnoise(px / (38.0 * uScale));
  float ang = (n - 0.5) * 3.6 + mix(0.3, 1.2, smoothstep(0.35, 0.65, uv.y));
  vec2 dir = vec2(cos(ang), sin(ang));
  // Dabs: cells along which a stroke starts and ends, each with its own length and tint.
  vec2 cellId = floor(px / (6.0 * uScale) + n * 1.7);
  float cr = hash12(cellId);
  float len = (1.5 + 1.5 * far + 1.0 * cr) * uScale;

  vec3 stroke = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float t = float(i) / 6.0 - 0.5;
    stroke += tap(uv + dir * t * len * texelSize);
  }
  stroke /= 7.0;

  // No blur beyond the stroke itself: edges stay where they are, the paint only breaks up what lies between them.
  vec3 paintC = stroke;
  paintC = paintC / max(vec3(1.0) - paintC, vec3(0.02));
  vec3 col = mix(inputColor.rgb, paintC, 0.8 * b);

  // Air: the far shore drawn into a luminous haze (not the sky, which is already its own colour).
  if (!sky) col = mix(col, uHaze, 0.16 * far * far * s);

  // Mist (the way in by boat): never one flat grey. Slow drifts of lilac, green and rose through it, as Monet
  // paints a morning on the Seine, and a glow where the sun is trying to come through.
  if (uMist > 0.001) {
    float fogged = sky ? 1.0 : smoothstep(1.2, 8.0, dist);
    float aspect = texelSize.y / texelSize.x;
    vec2 q = uv * vec2(aspect, 1.0);
    float d1 = vnoise(q * 2.3 + vec2(uTime * 0.025, 0.3));
    float d2 = vnoise(q * 4.1 - vec2(0.7, uTime * 0.018));
    vec3 drift = mix(vec3(0.92, 0.9, 1.1), vec3(0.93, 1.06, 0.97), smoothstep(0.25, 0.75, d1));
    drift *= mix(vec3(1.0), vec3(1.1, 0.97, 0.94), smoothstep(0.45, 0.85, d2));
    float w = uMist * fogged;
    col = mix(col, col * drift, w);
    vec2 sp = (uv * 2.0 - 1.0 - uSun.xy) * vec2(aspect, 1.0);
    // Light with no disc to it: the sun itself is never seen in the mist.
    float glow = exp(-dot(sp, sp) * 0.9) * 0.62;
    col += uSunGlow * glow * uSun.z * mix(0.35, 1.0, fogged);
  }

  // The sun breaking through: the whole view floods warm, and shafts of light slant down through
  // the last of the mist ahead, before the shadows settle into a clear morning.
  if (uBurst > 0.001) {
    float aspect = texelSize.y / texelSize.x;
    vec2 q = uv * vec2(aspect, 1.0);
    float across = dot(q, normalize(vec2(1.0, 0.55)));
    float shaft = smoothstep(0.5, 0.92, vnoise(vec2(across * 7.0, uTime * 0.04))) * smoothstep(0.0, 0.9, uv.y);
    float aired = sky ? 0.6 : smoothstep(2.5, 14.0, dist);
    col += vec3(1.0, 0.82, 0.55) * shaft * aired * 0.32 * uBurst;
    col = mix(col, col * vec3(1.18, 1.07, 0.88) + vec3(0.05, 0.035, 0.0), uBurst * 0.75);
  }

  // Colour, a little even up close so the whole reads as one canvas: blue-violet shadows, warm lights, high key.
  // Monet's greens are never a screen's green: what is purely green turns toward olive, ochre and
  // a cool jade, and the whole is held a little below full saturation, warm in the lights.
  float g = s * (0.35 + 0.65 * reach);
  float gx = max(col.g - max(col.r, col.b), 0.0);
  col += vec3(0.62, -0.04, -0.1) * gx * g;
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float l = lum / (1.0 + lum);
  vec3 tint = mix(vec3(0.9, 0.9, 1.08), vec3(1.12, 1.04, 0.8), smoothstep(0.12, 0.55, l));
  col = mix(col, col * tint, 0.85 * g);
  col = mix(vec3(lum), col, 1.0 - 0.05 * g);
  col *= 1.0 + 0.12 * g;
  // Lift the darkest darks toward violet: no black in a plein-air canvas.
  col += vec3(0.03, 0.026, 0.05) * (1.0 - smoothstep(0.0, 0.3, l)) * g;

  // Broken colour: each dab a touch warmer or cooler, greener or rosier.
  // Not on the open sky, where square dabs read as a low-quality image rather than paint.
  float bb = sky ? 0.0 : b;
  vec2 jr = vec2(hash12(cellId + 17.0), hash12(cellId + 53.0)) - 0.5;
  col *= 1.0 + vec3(jr.x * 0.08, jr.y * 0.05, -jr.x * 0.07) * bb;
  col *= 1.0 + (cr - 0.5) * 0.05 * bb;

  outputColor = vec4(max(col, vec3(0.0)), inputColor.a);
}
`;

class ImpressionEffect extends Effect {
  constructor() {
    super('ImpressionEffect', fragment, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.CONVOLUTION | EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ['uStrength', new THREE.Uniform(0)],
        ['uScale', new THREE.Uniform(1)],
        ['uHaze', new THREE.Uniform(new THREE.Color('#e6dcc6'))],
        ['uMist', new THREE.Uniform(0)],
        ['uTime', new THREE.Uniform(0)],
        ['uSun', new THREE.Uniform(new THREE.Vector3())],
        ['uSunGlow', new THREE.Uniform(new THREE.Color())],
        ['uBurst', new THREE.Uniform(0)],
      ]),
    });
  }
}

const _up = new THREE.Vector3(0, 1, 0);
/** The garden's turn in the world: its light is given in its own frame. */
const GARDEN_ROTATION = WORLD.rooms.find((r) => r.def.id === 'garden')?.placement.rotation ?? 0;

/** The rooms painted this way, with the haze each draws its distance into. */
const ROOMS: Record<string, THREE.Color> = { garden: DAY.air };

/** The effect, driven each frame: on in the garden (and its doorway), off elsewhere; eases so it never pops. */
export const Impression = forwardRef<ImpressionEffect>(function Impression(_, ref) {
  const effect = useMemo(() => new ImpressionEffect(), []);
  useImperativeHandle(ref, () => effect, [effect]);
  const size = useThree((s) => s.size);
  const sun = useMemo(() => ({ dir: new THREE.Vector3(), ndc: new THREE.Vector3(), gold: new THREE.Color('#ffd9a0') }), []);
  useFrame(({ camera }, dt) => {
    const { currentRoomId } = useMuseum.getState();
    const haze = currentRoomId ? ROOMS[currentRoomId] : undefined;
    const target = haze ? 1 : 0;
    if (haze) (effect.uniforms.get('uHaze')!.value as THREE.Color).copy(haze);
    const u = effect.uniforms.get('uStrength')!;
    u.value += (target - u.value) * Math.min(1, dt * 2);
    // From the boat, the garden's look comes up (and goes) with its morning, a little at a time.
    if (currentRoomId === 'garden' && MIST.dawn > 0) u.value = 1 - MIST.dawn;
    if (target === 0 && u.value < 0.002) u.value = 0;
    // Brush size follows the screen's height.
    effect.uniforms.get('uScale')!.value = Math.max(0.6, size.height / 900);
    // The mist on the way into the garden, and the sun behind it (strongest as it starts to break through).
    const mist = currentRoomId === 'garden' ? (1 - MIST.clear) * (1 - MIST.dawn) : 0;
    effect.uniforms.get('uMist')!.value = mist;
    effect.uniforms.get('uTime')!.value += dt;
    // The sun's moment: rises as the mist thins past halfway, peaks, and settles as it clears.
    const c = currentRoomId === 'garden' ? MIST.clear : 1;
    const t = Math.min(1, Math.max(0, (c - 0.5) / 0.48));
    effect.uniforms.get('uBurst')!.value = c < 0.999 ? Math.sin(Math.PI * t * t * (3 - 2 * t)) : 0;
    const sunU = effect.uniforms.get('uSun')!.value as THREE.Vector3;
    if (mist > 0.001) {
      sun.dir.copy(DAY.sunDir).applyAxisAngle(_up, GARDEN_ROTATION);
      sun.ndc.copy(camera.position).addScaledVector(sun.dir, 50).project(camera);
      const ahead = sun.ndc.z < 1 && Math.abs(sun.ndc.x) < 2.2 && Math.abs(sun.ndc.y) < 2.2;
      const k = (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, MIST.clear / 0.85))) * Math.min(1, mist * 4);
      sunU.set(sun.ndc.x, sun.ndc.y, ahead ? k : 0);
      (effect.uniforms.get('uSunGlow')!.value as THREE.Color).copy(sun.gold).multiplyScalar(0.5);
    } else sunU.z = 0;
  });
  return <primitive object={effect} dispose={null} />;
});
