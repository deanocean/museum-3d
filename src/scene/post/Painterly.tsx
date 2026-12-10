import { useFrame, useThree } from '@react-three/fiber';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { forwardRef, useImperativeHandle, useMemo } from 'react';
import * as THREE from 'three';
import { COURTYARD, FOOTPRINTS, STREET } from '../../content/rooms/figurative';
import { toLocal, toWorld } from '../../lib/geometry';
import { useMuseum } from '../../state/store';
import { WORLD } from '../../world/world';
import { gangProgress } from '../themes/delft/Gang';

/**
 * Turns the rendered image toward an oil painting, for the hall of forms
 * only: the visitor should feel they stand somewhere between the real room
 * and Vermeer's canvas.
 *
 *  - Kuwahara filter: flattens texture noise into soft blocks of colour with
 *    clean edges, like strokes laid with a soft brush.
 *  - Canvas: a fine plain weave in the paint, catching light on its threads.
 *  - Palette: shadows drawn toward a cool grey-blue, lights toward warm
 *    lead-tin yellow, colour slightly muted (Vermeer's restraint).
 *  - Pointillés: the small bright dots Vermeer set on highlights (bread,
 *    brass, the rims of jugs), where a highlight meets local contrast.
 *
 * `uStrength` (0..1) blends all of it; it rises where a painter stood.
 * All arithmetic is guarded (no pow of a negative, no divide by zero), since
 * a NaN here would be spread across the screen by the bloom.
 */
const fragment = /* glsl */ `
uniform float uStrength;
uniform float uRadius;
uniform float uTime;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Mean and variance of one quadrant of the Kuwahara window.
void quadrant(vec2 uv, vec2 dir, float r, inout vec3 mean, inout float variance) {
  vec3 sum = vec3(0.0);
  vec3 sum2 = vec3(0.0);
  float n = 0.0;
  for (int j = 0; j <= 4; j++) {
    for (int i = 0; i <= 4; i++) {
      vec2 o = vec2(float(i), float(j)) * (r / 4.0) * dir;
      vec3 c = texture2D(inputBuffer, uv + o * texelSize).rgb;
      // Compress highlights so the sun patches do not dominate the averages.
      c = c / (1.0 + c);
      sum += c;
      sum2 += c * c;
      n += 1.0;
    }
  }
  mean = sum / n;
  vec3 v = max(sum2 / n - mean * mean, vec3(0.0));
  variance = v.r + v.g + v.b;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float s = clamp(uStrength, 0.0, 1.0);
  if (s <= 0.001) { outputColor = inputColor; return; }

  float r = max(uRadius * s, 0.5);
  vec3 m0, m1, m2, m3;
  float v0, v1, v2, v3;
  quadrant(uv, vec2(-1.0, -1.0), r, m0, v0);
  quadrant(uv, vec2(1.0, -1.0), r, m1, v1);
  quadrant(uv, vec2(1.0, 1.0), r, m2, v2);
  quadrant(uv, vec2(-1.0, 1.0), r, m3, v3);
  // Soft choice between quadrants: weight each by 1/variance^k (no hard seams).
  vec4 w = 1.0 / (1e-4 + vec4(v0, v1, v2, v3) * 400.0);
  w = w * w;
  vec3 paintC = (m0 * w.x + m1 * w.y + m2 * w.z + m3 * w.w) / max(w.x + w.y + w.z + w.w, 1e-6);
  // Undo the highlight compression (paintC < 1 always).
  paintC = paintC / max(vec3(1.0) - paintC, vec3(0.02));

  vec3 base = inputColor.rgb;
  vec3 col = mix(base, paintC, s);

  // Palette: cool in shadow, warm in light, a little muted.
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float l = lum / (1.0 + lum);
  vec3 shadowTint = vec3(0.86, 0.93, 1.06);
  vec3 lightTint = vec3(1.07, 1.0, 0.86);
  vec3 tint = mix(shadowTint, lightTint, smoothstep(0.12, 0.6, l));
  col = mix(col, col * tint, 0.7 * s);
  col = mix(col, vec3(lum), 0.12 * s);

  // Pointillés: tiny bright dots on highlights where the image has detail.
  vec2 px = uv / texelSize;
  vec2 cell = floor(px / 3.0);
  float dotRnd = hash12(cell);
  float detail = clamp((v0 + v1 + v2 + v3) * 60.0, 0.0, 1.0);
  float hi = smoothstep(0.55, 0.8, l);
  float dots = step(0.78, dotRnd) * hi * detail;
  col += vec3(1.0, 0.95, 0.82) * dots * 0.6 * s * (lum + 0.2);

  // Canvas: plain weave in screen space, threads about 3 px apart.
  vec2 q = px / 3.2;
  float warp = sin(q.x * 3.14159) * 0.5 + 0.5;
  float weft = sin(q.y * 3.14159) * 0.5 + 0.5;
  float checker = step(0.5, fract((floor(q.x) + floor(q.y)) * 0.5));
  float thread = mix(warp, weft, checker);
  float grain = hash12(floor(px)) - 0.5;
  col *= 1.0 + ((thread - 0.5) * 0.03 + grain * 0.025) * s;

  outputColor = vec4(max(col, vec3(0.0)), inputColor.a);
}
`;

class PainterlyEffect extends Effect {
  constructor() {
    super('PainterlyEffect', fragment, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, THREE.Uniform>([
        ['uStrength', new THREE.Uniform(0)],
        ['uRadius', new THREE.Uniform(3)],
        ['uTime', new THREE.Uniform(0)],
      ]),
    });
  }
}

/** Where each painter stood, world space. */
const ROOM = WORLD.rooms.find((r) => r.def.id === 'figurative');
const SPOTS = (() => {
  const room = ROOM;
  if (!room) return [];
  return Object.values(FOOTPRINTS).map((f) => toWorld(f.at, room.placement));
})();

/** The filter's strength out of doors (street, courtyard): enough to soften edges into paint, not to blur the brick. */
const OUTDOOR_STRENGTH = 0.38;

/**
 * The effect, driven each frame: on inside the hall of forms (0.7), full at
 * a painter's footprint, off everywhere else. Eases so it never pops.
 */
export const Painterly = forwardRef<PainterlyEffect>(function Painterly(_, ref) {
  const effect = useMemo(() => new PainterlyEffect(), []);
  useImperativeHandle(ref, () => effect, [effect]);
  const size = useThree((s) => s.size);
  useFrame((state, dt) => {
    const s = useMuseum.getState();
    const inside = s.isolatedShown === 'figurative' && s.insideRoom && s.currentRoomId === 'figurative';
    // Out in the street or the courtyard the walls carry their own brushwork (painted into their textures), so the
    // screen filter is only a light touch there: at full strength it smeared leaves into blocks and blurred the brick,
    // and with none the scene lost the picture's hand.
    let outdoors = false;
    if (inside && ROOM) {
      const [lx, lz] = toLocal([state.camera.position.x, state.camera.position.z], ROOM.placement);
      if (lx > STREET.houseX - 0.05 || lz < COURTYARD.houseZ - 0.05) outdoors = true;
    }
    let near = 0;
    if (inside && !outdoors) {
      const p = state.camera.position;
      for (const [x, z] of SPOTS) near = Math.max(near, 1 - Math.min(1, Math.hypot(p.x - x, p.z - z) / 1.6));
    }
    // Down the gang the look deepens step by step, so stepping through the door changes nothing at once.
    const gang = THREE.MathUtils.smoothstep(gangProgress.value, 0.15, 1);
    const target = outdoors ? OUTDOOR_STRENGTH : inside ? 0.85 + 0.15 * near * near : 0.85 * gang;
    const u = effect.uniforms.get('uStrength')!;
    u.value += (target - u.value) * Math.min(1, dt * 3);
    if (target === 0 && u.value < 0.002) u.value = 0;
    // Brush size follows the screen's height.
    effect.uniforms.get('uRadius')!.value = 5 * Math.max(0.6, size.height / 900);
    effect.uniforms.get('uTime')!.value = state.clock.elapsedTime;
  });
  return <primitive object={effect} dispose={null} />;
});
