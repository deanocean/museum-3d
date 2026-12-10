import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { VeilLook } from '../../ThresholdVeil';
import meta from '../../../content/generated/garden-light.json';

/** The morning light: the sun the bake was lit by (meta.json), and the sky and haze round it. */
export const MORNING = {
  sunDir: new THREE.Vector3(...(meta.sun.dir as [number, number, number])).normalize(),
  sunColor: new THREE.Color(...(meta.sun.color as [number, number, number])),
  sunStrength: meta.sun.strength,
  zenith: new THREE.Color('#8fb0cf'),
  horizon: new THREE.Color('#efe3cb'),
  haze: '#e6dcc6',
  skyFill: '#c9d8e6',
  groundFill: '#4c5a36',
  fill: 1.1,
  // Morning mist with the garden's green already in it, so the way in is not a blank white wall.
  veil: { base: '#b7bfa4', mist: '#4f6446', stars: false } satisfies VeilLook,
};

const vertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragment = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uTime;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
  float sd = max(dot(d, uSunDir), 0.0);
  float s2 = sd * sd, s8 = s2 * s2; s8 *= s8;
  float s64 = s8 * s8; s64 *= s64; s64 *= s64;
  col += uSunColor * (s8 * 0.35 + s64 * 0.6);
  col += uSunColor * 0.18 * s2 * (1.0 - h) * (1.0 - h);
  // Thin summer cloud, soft and broken, high up.
  vec2 p = d.xz / (d.y + 0.12) * 0.6 + uTime * vec2(0.004, 0.002);
  float c = smoothstep(0.52, 0.85, fbm(p * 1.3)) * smoothstep(0.02, 0.25, d.y);
  col = mix(col, mix(vec3(0.97, 0.95, 0.92), uSunColor, 0.25 + 0.5 * s8), c * 0.55);
  // Below the horizon: the haze the far shore dissolves into.
  col = mix(col, uHorizon, smoothstep(0.02, -0.08, d.y));
  col += uSunColor * smoothstep(0.99965, 0.9999, sd) * 4.0;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** A dome of morning sky that travels with the visitor (inside the camera's 80 m far plane). */
export function GardenSky() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          uZenith: { value: MORNING.zenith },
          uHorizon: { value: MORNING.horizon },
          uSunDir: { value: MORNING.sunDir },
          uSunColor: { value: MORNING.sunColor },
          uTime: { value: 0 },
        },
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(({ camera }, delta) => {
    material.uniforms.uTime.value += delta;
    const m = mesh.current;
    if (!m?.parent) return;
    // Follow the camera, in the room's frame.
    m.position.copy(m.parent.worldToLocal(camera.position.clone()));
  });
  return (
    <mesh ref={mesh} material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[70, 48, 24]} />
    </mesh>
  );
}
