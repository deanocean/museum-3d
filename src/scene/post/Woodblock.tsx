import { useFrame, useThree } from '@react-three/fiber';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { forwardRef, useImperativeHandle, useMemo } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../../state/store';

/**
 * The floating world seen as a woodblock print. Runs after tone mapping:
 *
 *  - Colour: a print has no film curve, so the curve is undone and each
 *    block shows the colour it was cut for (the scene's flat colours are
 *    chosen as the prints' own: Prussian blue, vermilion, paper white).
 *  - Key block: a thin ink line wherever the depth folds or breaks (the
 *    Laplacian of 1/z, which is zero across any flat face), a little uneven
 *    as a carved line is, and paler with distance.
 *  - Paper: hand-made washi, its fibres and the faint mottling the baren
 *    leaves in a flat area of colour.
 *
 * `uStrength` (0..1) blends all of it; it is on only in the floating world.
 * All arithmetic is guarded: a NaN here would be spread by the bloom.
 */
const fragment = /* glsl */ `
uniform float uStrength;
uniform float uScale;
uniform float uMist;
uniform vec3 uInk;
uniform mat3 uOutInv;
uniform mat3 uInInv;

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

// The inverse of three's ACES filmic curve (exposure 1): output matrix, the RRT/ODT fit, input matrix.
vec3 untone(vec3 c) {
  c = uOutInv * clamp(c, 0.0, 1.0);
  vec3 y = clamp(c, 0.0, 0.985);
  vec3 A = 1.0 - 0.983729 * y;
  vec3 B = 0.0245786 - 0.4329510 * y;
  vec3 C = -(0.000090537 + 0.238081 * y);
  vec3 v = (-B + sqrt(max(B * B - 4.0 * A * C, vec3(0.0)))) / (2.0 * A);
  return max(uInInv * v * 0.6, vec3(0.0));
}

float invZ(vec2 uv) {
  float d = readDepth(uv);
  return 1.0 / max(-getViewZ(d), 0.05);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  float s = clamp(uStrength, 0.0, 1.0);
  if (s <= 0.001) { outputColor = inputColor; return; }

  vec3 col = mix(inputColor.rgb, untone(inputColor.rgb), s);
  vec2 px = uv / texelSize;

  // Key block.
  vec2 o = texelSize * uScale;
  float c = invZ(uv);
  float lap = abs(invZ(uv + vec2(o.x, 0.0)) + invZ(uv - vec2(o.x, 0.0)) + invZ(uv + vec2(0.0, o.y)) + invZ(uv - vec2(0.0, o.y)) - 4.0 * c);
  lap += 0.5 * abs(invZ(uv + o) + invZ(uv - o) + invZ(uv + vec2(o.x, -o.y)) + invZ(uv + vec2(-o.x, o.y)) - 4.0 * c);
  // Only the near side of a break carries the line (the far side of a silhouette is the background's).
  float nearest = max(max(invZ(uv + vec2(o.x, 0.0)), invZ(uv - vec2(o.x, 0.0))), max(invZ(uv + vec2(0.0, o.y)), invZ(uv - vec2(0.0, o.y))));
  float own = step(nearest, c * 1.04);
  float rel = lap / c;
  float wobble = 0.75 + 0.5 * vnoise(px / (5.0 * uScale));
  float line = smoothstep(0.022 * wobble, 0.06 * wobble, rel);
  line = max(line * own, smoothstep(0.25, 0.6, rel) * 0.6);
  float dist = 1.0 / c;
  float ink = line * mix(0.95, 0.6, smoothstep(12.0, 60.0, dist));
  // In the evening mist the far world has no key block, only colour (mist and trees painted before it leave no depth to hide its lines).
  ink *= 1.0 - uMist * smoothstep(24.0, 32.0, dist);
  // Nor has anything behind soft things that leave no depth (COVERS_INK): they have worn the picture's alpha down.
  ink *= smoothstep(0.35, 0.95, inputColor.a);
  col = mix(col, uInk, ink * s);

  // Paper: fibres, grain and the baren's mottling, as variation only (the colours keep their value).
  float mott = vnoise(px / (110.0 * uScale)) * 0.6 + vnoise(px / (34.0 * uScale)) * 0.4;
  float grain = hash12(floor(px)) - 0.5;
  vec2 fq = vec2(px.x / (26.0 * uScale), px.y / (2.2 * uScale));
  float fibre = smoothstep(0.72, 0.9, vnoise(fq + vnoise(px / 60.0) * 3.0));
  col *= 1.0 + s * ((mott - 0.5) * 0.06 + grain * 0.028 + fibre * 0.035);

  outputColor = vec4(max(col, vec3(0.0)), mix(inputColor.a, 1.0, s));
}
`;

// three's ACESFilmicToneMapping matrices (as written there, column-major), inverted once here.
const OUT = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
const IN = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777);

/**
 * Blending for soft things that leave no depth (mist, painted trees, petals): laid over the picture as
 * usual, but each also takes its cover out of the picture's alpha, so the key block does not draw the
 * lines of what lies behind over it.
 */
export const COVERS_INK = {
  transparent: true,
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
} as const;

/** How misty the far world is (themes/ukiyo/look.ts sets it), 0..1. */
export const PRINT_MIST = new THREE.Uniform(0);

class WoodblockEffect extends Effect {
  constructor() {
    super('WoodblockEffect', fragment, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ['uStrength', new THREE.Uniform(0)],
        ['uScale', new THREE.Uniform(1)],
        ['uMist', PRINT_MIST],
        ['uInk', new THREE.Uniform(new THREE.Color('#1c1f2c'))],
        ['uOutInv', new THREE.Uniform(OUT.clone().invert())],
        ['uInInv', new THREE.Uniform(IN.clone().invert())],
      ]),
    });
  }
}

/** The rooms seen as prints. */
const ROOMS = new Set(['ukiyo']);

/**
 * Set by a passage that turns into a print on the way (the floating world's
 * hall of cloth): 0..1 overrides the room's own setting, null lets it be.
 */
export const PRINT_BLEND: { value: number | null } = { value: null };

/** On in the floating world, off elsewhere; eases so it never pops. Must come after tone mapping. */
export const Woodblock = forwardRef<WoodblockEffect>(function Woodblock(_, ref) {
  const effect = useMemo(() => new WoodblockEffect(), []);
  useImperativeHandle(ref, () => effect, [effect]);
  const size = useThree((s) => s.size);
  useFrame((_, dt) => {
    const { currentRoomId, isolatedShown } = useMuseum.getState();
    const on = !!currentRoomId && ROOMS.has(currentRoomId) && isolatedShown === currentRoomId;
    const u = effect.uniforms.get('uStrength')!;
    const target = PRINT_BLEND.value ?? (on ? 1 : 0);
    u.value += (target - u.value) * Math.min(1, dt * (PRINT_BLEND.value === null ? 3 : 8));
    if (!on && u.value < 0.002) u.value = 0;
    effect.uniforms.get('uScale')!.value = 1.6 * Math.max(0.75, size.height / 900);
  });
  return <primitive object={effect} dispose={null} />;
});

/** How much of the bloom and vignette a room keeps (a print has neither). */
export function postGrade(roomId: string | null) {
  if (PRINT_BLEND.value !== null) return 1 - PRINT_BLEND.value;
  return roomId && ROOMS.has(roomId) ? 0 : 1;
}
