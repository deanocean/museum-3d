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
 *  - Soft focus: past a few metres the image melts into a wider blur, the
 *    way Monet lets the far bank dissolve.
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
  float len = (2.5 + 4.5 * far + 2.0 * cr) * uScale;

  vec3 stroke = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float t = float(i) / 6.0 - 0.5;
    stroke += tap(uv + dir * t * len * texelSize);
  }
  stroke /= 7.0;

  // Soft focus: a ring of taps, wider with distance, across the stroke.
  float r = (1.5 + 6.0 * far) * uScale;
  vec3 soft = stroke * 2.0;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.0472 + cr * 3.0;
    soft += tap(uv + vec2(cos(a), sin(a)) * r * texelSize);
  }
  soft /= 8.0;

  vec3 paintC = mix(stroke, soft, 0.2 + 0.5 * far);
  paintC = paintC / max(vec3(1.0) - paintC, vec3(0.02));
  vec3 col = mix(inputColor.rgb, paintC, b);

  // Air: the far shore drawn into a luminous haze (not the sky, which is already its own colour).
  if (!sky) col = mix(col, uHaze, 0.3 * far * far * s);

  // Colour, a little even up close so the whole reads as one canvas: blue-violet shadows, warm lights, high key, fuller colour.
  float g = s * (0.35 + 0.65 * reach);
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float l = lum / (1.0 + lum);
  vec3 tint = mix(vec3(0.86, 0.9, 1.12), vec3(1.07, 1.02, 0.88), smoothstep(0.15, 0.6, l));
  col = mix(col, col * tint, 0.8 * g);
  col = mix(vec3(lum), col, 1.0 + 0.3 * g);
  col *= 1.0 + 0.12 * g;
  // Lift the darkest darks toward violet: no black in a plein-air canvas.
  col += vec3(0.03, 0.026, 0.05) * (1.0 - smoothstep(0.0, 0.3, l)) * g;

  // Broken colour: each dab a touch warmer or cooler, greener or rosier.
  vec2 jr = vec2(hash12(cellId + 17.0), hash12(cellId + 53.0)) - 0.5;
  col *= 1.0 + vec3(jr.x * 0.12, jr.y * 0.07, -jr.x * 0.1) * b;
  col *= 1.0 + (cr - 0.5) * 0.08 * b;

  // Canvas grain, faint.
  col *= 1.0 + (hash12(floor(px)) - 0.5) * 0.025 * b;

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
      ]),
    });
  }
}

/** The rooms painted this way, with the haze each draws its distance into. */
const ROOMS: Record<string, string> = { garden: '#d8dcbc' };

/** The effect, driven each frame: on in the garden (and its doorway), off elsewhere; eases so it never pops. */
export const Impression = forwardRef<ImpressionEffect>(function Impression(_, ref) {
  const effect = useMemo(() => new ImpressionEffect(), []);
  useImperativeHandle(ref, () => effect, [effect]);
  const size = useThree((s) => s.size);
  useFrame((_, dt) => {
    const { currentRoomId } = useMuseum.getState();
    const haze = currentRoomId ? ROOMS[currentRoomId] : undefined;
    const target = haze ? 1 : 0;
    if (haze) (effect.uniforms.get('uHaze')!.value as THREE.Color).set(haze);
    const u = effect.uniforms.get('uStrength')!;
    u.value += (target - u.value) * Math.min(1, dt * 2);
    if (target === 0 && u.value < 0.002) u.value = 0;
    // Brush size follows the screen's height.
    effect.uniforms.get('uScale')!.value = Math.max(0.6, size.height / 900);
  });
  return <primitive object={effect} dispose={null} />;
});
