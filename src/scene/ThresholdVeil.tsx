import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

const vertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * One slice of darkness: a near-black layer, a little more opaque with each
 * slice toward the far end, with a few faint points of light drifting in it.
 * Stacked along the end of a passage, the slices darken walls, floor and
 * ceiling step by step, so the passage seems to sink into depthless night
 * rather than stop at a surface.
 */
const fragment = /* glsl */ `
  uniform float uTime;
  uniform float uAlpha;
  uniform float uSeed;
  uniform vec2 uSize;
  uniform float uBack;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 p = vUv * uSize;
    // Barely-there drifting mist, so the dark is not flat.
    float m = noise(p * 0.8 + vec2(uTime * 0.03 + uSeed, -uTime * 0.02)) * 0.5 + noise(p * 2.1 - vec2(uTime * 0.05, uSeed)) * 0.25;
    vec3 col = vec3(0.004, 0.006, 0.016) + vec3(0.006, 0.01, 0.025) * m * uBack;
    float a = uAlpha * (0.9 + 0.2 * m);
    // Sparse points of light, at this slice's depth.
    vec2 q = p * 5.0 + vec2(uSeed * 13.0, -uTime * 0.12);
    vec2 cell = floor(q);
    vec2 f = fract(q) - 0.5;
    float h = hash(cell + uSeed);
    float star = 0.0;
    if (h > 0.965) {
      vec2 o = vec2(hash(cell + 3.1 + uSeed), hash(cell + 7.7 + uSeed)) - 0.5;
      float d = length(f - o * 0.6);
      star = smoothstep(0.07, 0.0, d) * (0.5 + 0.5 * sin(uTime * (0.7 + h * 2.0) + h * 60.0));
    }
    col += vec3(0.6, 0.7, 1.0) * star * 0.5;
    a = max(a, star * 0.6);
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

/** Slices of darkness over the last `depth` metres of a passage (see Passage), the farthest fully opaque. */
const SLICES = 10;

export function ThresholdVeil({ width, height, depth = 2.2 }: { width: number; height: number; depth?: number }) {
  const materials = useMemo(
    () =>
      Array.from({ length: SLICES }, (_, i) => {
        // i = 0 is the far end; opacity eases off toward the visitor.
        const t = i / (SLICES - 1);
        return new THREE.ShaderMaterial({
          vertexShader: vertex,
          fragmentShader: fragment,
          uniforms: {
            uTime: { value: 0 },
            uAlpha: { value: i === 0 ? 1 : 0.55 * Math.pow(1 - t, 1.1) + 0.06 },
            uSeed: { value: i * 1.731 },
            uSize: { value: new THREE.Vector2(width, height) },
            uBack: { value: i === 0 ? 1 : 0.3 },
          },
          transparent: i !== 0,
          depthWrite: i === 0,
        });
      }),
    [width, height],
  );
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  useFrame((_, delta) => {
    for (const m of materials) m.uniforms.uTime.value += delta;
  });
  return (
    <group userData={{ bake: 'skip' }}>
      {materials.map((m, i) => (
        // Slightly inside the walls, so no slice edge ever shows against them.
        <mesh key={i} position={[0, height / 2, (i / (SLICES - 1)) * depth]} material={m} renderOrder={10 - i}>
          <planeGeometry args={[width - 0.004, height - 0.004]} />
        </mesh>
      ))}
    </group>
  );
}
