import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

export const veilVertex = /* glsl */ `
  varying vec2 vUv;
  varying float vDist;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

/**
 * One slice of darkness: a near-black layer, a little more opaque with each
 * slice toward the far end, with a few faint points of light drifting in it.
 * Stacked along the end of a passage, the slices darken walls, floor and
 * ceiling step by step, so the passage seems to sink into depthless night
 * rather than stop at a surface.
 */
export const veilFragment = /* glsl */ `
  uniform float uTime;
  uniform float uAlpha;
  uniform float uSeed;
  uniform vec2 uSize;
  uniform float uBack;
  uniform vec3 uBase;
  uniform vec3 uMist;
  uniform float uStars;
  varying vec2 vUv;
  varying float vDist;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 p = vUv * uSize;
    // Barely-there drifting mist, so the dark is not flat.
    float m = noise(p * 0.8 + vec2(uTime * 0.03 + uSeed, -uTime * 0.02)) * 0.5 + noise(p * 2.1 - vec2(uTime * 0.05, uSeed)) * 0.25;
    vec3 col = uBase + uMist * m * uBack;
    float a = uAlpha * (0.9 + 0.2 * m);
    // Points of light at this slice's depth: two fine layers, pin-sharp at any
    // distance (never below a pixel, never swelling up close), each with its own
    // colour and a slow, uneven shimmer. The rare bright one carries a faint glint.
    vec3 stars = vec3(0.0);
    for (int L = 0; L < 2; L++) {
      float fl = float(L);
      float scale = 9.0 + fl * 13.0;
      vec2 q = p * scale + vec2(uSeed * 13.0 + fl * 5.3, -uTime * (0.05 + fl * 0.03));
      vec2 cell = floor(q);
      vec2 f = fract(q) - 0.5;
      float h = hash(cell + uSeed + fl * 7.0);
      if (h > 0.955 - fl * 0.02) {
        vec2 o = vec2(hash(cell + 3.1 + uSeed), hash(cell + 7.7 + uSeed)) - 0.5;
        vec2 d2 = f - o * 0.7;
        float d = length(d2);
        float px = length(fwidth(q));
        float size = mix(0.035, 0.09, pow(hash(cell + 2.9 + uSeed), 6.0)) * (1.0 - fl * 0.4);
        float r = max(size, px * 0.8);
        float core = smoothstep(r, r * 0.15, d) * (size * size) / (r * r);
        float bright = step(0.985, h + (1.0 - fl) * 0.01);
        float glint = bright * (exp(-abs(d2.x) * 30.0) * exp(-d2.y * d2.y * 4000.0) + exp(-abs(d2.y) * 30.0) * exp(-d2.x * d2.x * 4000.0)) * 0.35;
        float halo = exp(-d * d / (size * size * 9.0)) * 0.12;
        float tw = 0.65 + 0.35 * sin(uTime * (0.5 + h * 1.7) + h * 60.0) * sin(uTime * 0.31 + h * 17.0);
        vec3 tint = mix(vec3(0.7, 0.8, 1.15), vec3(1.15, 0.98, 0.78), hash(cell + 9.1 + uSeed));
        stars += tint * (core * 1.6 + halo + glint) * tw * (1.0 - fl * 0.45);
      }
    }
    // Fade a slice's stars as the visitor walks up to it, so none sweeps past the eye.
    stars *= smoothstep(0.35, 1.2, vDist) * uStars;
    col += stars * 0.6;
    a = max(a, min(1.0, dot(stars, vec3(0.33)) * 0.9));
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

/**
 * What a veil is made of: the night's star-pricked dark by default; a gallery
 * may hang another (the summit's is cloud). Colours in sRGB.
 */
export interface VeilLook {
  base: string;
  mist: string;
  stars: boolean;
}
export const NIGHT_VEIL: VeilLook = { base: '#0c0f1f', mist: '#121a2c', stars: true };

/** The veil's look as shader uniforms, for any material built on veilFragment. */
export function veilUniforms(look: VeilLook = NIGHT_VEIL) {
  return {
    uBase: { value: new THREE.Color(look.base) },
    uMist: { value: new THREE.Color(look.mist) },
    uStars: { value: look.stars ? 1 : 0 },
  };
}

/** Slices of darkness over the last `depth` metres of a passage (see Passage), the farthest fully opaque. */
const SLICES = 10;
/**
 * A pale veil (cloud, mist) shows each slice's edge as a band where it cuts
 * the walls, so it is cut finer; the dark star veil hides them at ten.
 */
function slicesFor(look?: VeilLook) {
  return look && !look.stars ? 28 : SLICES;
}

export function ThresholdVeil({ width, height, depth = 2.2, look }: { width: number; height: number; depth?: number; look?: VeilLook }) {
  const materials = useMemo(
    () =>
      Array.from({ length: slicesFor(look) }, (_, i) => {
        // i = 0 is the far end; opacity eases off toward the visitor.
        const n = slicesFor(look);
        const t = i / (n - 1);
        // More, thinner slices keep the same total opacity: each passes (1 − a)^(SLICES / n) of the light behind it.
        const a = 0.8 * Math.pow(1 - t, 1.6) + 0.05;
        return new THREE.ShaderMaterial({
          vertexShader: veilVertex,
          fragmentShader: veilFragment,
          uniforms: {
            uTime: { value: 0 },
            uAlpha: { value: i === 0 ? 1 : 1 - Math.pow(1 - a, SLICES / n) },
            uSeed: { value: i * 1.731 },
            uSize: { value: new THREE.Vector2(width, height) },
            uBack: { value: i === 0 ? 1 : 0.3 },
            ...veilUniforms(look),
          },
          transparent: i !== 0,
          depthWrite: i === 0,
          // Seen from both sides: walking out of the gallery, the visitor passes
          // back through the same slices, from the dark toward the light.
          side: THREE.DoubleSide,
        });
      }),
    [width, height, look],
  );
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  useFrame((_, delta) => {
    for (const m of materials) m.uniforms.uTime.value += delta;
  });
  return (
    <group userData={{ bake: 'skip' }}>
      {materials.map((m, i) => (
        // Slightly inside the walls, so no slice edge ever shows against them.
        <mesh key={i} position={[0, height / 2, (i / (materials.length - 1)) * depth]} material={m} renderOrder={10 - (i * 9) / (materials.length - 1)}>
          <planeGeometry args={[width - 0.004, height - 0.004]} />
        </mesh>
      ))}
    </group>
  );
}
