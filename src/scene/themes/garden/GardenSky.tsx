import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { DAY, MIST } from './daylight';

/** The morning light lives with the rest of the garden's light (daylight.ts). */
export { MORNING } from './daylight';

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
uniform float uClouds;
uniform vec3 uMist;
uniform float uVeil;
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
  // Summer cloud: thin and broken in the morning; by noon fuller, white heaps that lie in the pond.
  vec2 p = d.xz / (d.y + 0.12) * 0.6 + uTime * vec2(0.004, 0.002);
  float c = smoothstep(0.52 - 0.1 * uClouds, 0.85 - 0.07 * uClouds, fbm(p * 1.3)) * smoothstep(0.02, 0.25, d.y);
  col = mix(col, mix(vec3(0.97, 0.95, 0.92), uSunColor, 0.25 + 0.5 * s8), c * mix(0.55, 0.92, uClouds));
  // Below the horizon: the haze the far shore dissolves into.
  col = mix(col, uHorizon, smoothstep(0.02, -0.08, d.y));
  col += uSunColor * smoothstep(0.99965, 0.9999, sd) * 4.0;
  // Under thick mist there is no sky, only the mist's own colour: else the ground and the far shore stand out against it as flat shapes.
  col = mix(col, uMist, uVeil);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** A dome of sky (morning, turning to noon as the visitor walks: DAY) that travels with the visitor (inside the camera's 80 m far plane). */
export function GardenSky() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          uZenith: { value: DAY.zenith },
          uHorizon: { value: DAY.horizon },
          uSunDir: { value: DAY.sunDir },
          uSunColor: { value: DAY.sunColor },
          uTime: { value: 0 },
          uClouds: { value: DAY.clouds },
          uMist: { value: new THREE.Color() },
          uVeil: { value: 0 },
        },
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(({ camera, scene }, delta) => {
    material.uniforms.uTime.value += delta;
    material.uniforms.uClouds.value = DAY.clouds;
    if (scene.fog) material.uniforms.uMist.value.copy(scene.fog.color);
    material.uniforms.uVeil.value = 1 - THREE.MathUtils.smoothstep(MIST.clear, 0.1, 0.7);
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
