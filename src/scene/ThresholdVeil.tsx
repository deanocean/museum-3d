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
 * A curtain of night mist: deep blue, slowly folding, with faint points of
 * light drifting in it. It hints at what lies beyond without showing it.
 */
const fragment = /* glsl */ `
  uniform float uTime;
  uniform vec2 uSize;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; } return v; }
  void main() {
    vec2 p = vUv * uSize;
    float t = uTime * 0.06;
    // Mist that folds slowly, like fabric in a faint draught.
    float m = fbm(p * 0.9 + vec2(t, -t * 0.6) + fbm(p * 0.6 - t) * 1.2);
    vec3 col = mix(vec3(0.004, 0.007, 0.02), vec3(0.03, 0.05, 0.12), smoothstep(0.3, 0.85, m));
    // A soft glow from beyond, strongest low in the middle.
    float cx = abs(vUv.x - 0.5) * 2.0;
    col += vec3(0.03, 0.045, 0.1) * exp(-cx * cx * 2.5) * (1.0 - vUv.y * 0.6);
    // Points of light drifting slowly upward through it.
    vec2 q = p * 7.0 + vec2(0.0, -uTime * 0.25);
    vec2 cell = floor(q);
    vec2 f = fract(q) - 0.5;
    float h = hash(cell);
    if (h > 0.9) {
      vec2 o = vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5;
      float d = length(f - o * 0.6);
      float tw = 0.5 + 0.5 * sin(uTime * (1.0 + h * 3.0) + h * 50.0);
      col += vec3(0.75, 0.82, 1.0) * smoothstep(0.08, 0.0, d) * tw * 0.8;
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/** The veil across the end of a passage into an isolated gallery (see Passage). */
export function ThresholdVeil({ width, height }: { width: number; height: number }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: { uTime: { value: 0 }, uSize: { value: new THREE.Vector2(width, height) } },
      }),
    [width, height],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame((_, delta) => {
    material.uniforms.uTime.value += delta;
  });
  return (
    <mesh position-y={height / 2} material={material} userData={{ bake: 'skip' }}>
      <planeGeometry args={[width, height]} />
    </mesh>
  );
}
