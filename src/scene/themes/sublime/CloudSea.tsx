import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { NOISE_GLSL } from './noise.glsl';
import { SKY_RADIUS } from './Sky';
import { WEATHER } from './weather';

/** Height of the cloud tops below the rock the visitor walks on, metres. */
export const SEA_LEVEL = -7;
const SIZE = SKY_RADIUS * 2;

const vertex = /* glsl */ `
uniform vec2 uOffset;
uniform float uTime;
uniform float uChurn;
varying vec2 vPlan;
varying float vHeight;
${NOISE_GLSL}
float swell(vec2 q) {
  vec2 p = q * 0.045 + uTime * vec2(0.006, 0.0025) * (1.0 + 4.0 * uChurn);
  float n = fbm(p + fbm(p * 0.6 - uTime * 0.004) * (0.6 + 1.2 * uChurn));
  return n;
}
void main() {
  // Plane laid flat: local (x, y) is plan (x, −z).
  vec2 plan = vec2(position.x, -position.y) + uOffset;
  float n = swell(plan);
  vHeight = n;
  vPlan = plan;
  vec3 p = position;
  // Billows: low mounds in calm weather, a heaving swell in the storm.
  p.z += (n - 0.5) * (2.2 + 3.5 * uChurn);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const fragment = /* glsl */ `
uniform vec2 uOffset;
uniform vec3 uEye;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uLit;
uniform vec3 uShade;
uniform vec3 uHorizon;
uniform float uTime;
uniform float uChurn;
uniform float uFlash;
uniform float uSunGlow;
varying vec2 vPlan;
varying float vHeight;
${NOISE_GLSL}
void main() {
  vec2 p = vPlan * 0.045 + uTime * vec2(0.006, 0.0025) * (1.0 + 4.0 * uChurn);
  // Fine billowing on top of the swell, and light from the sun's side of each billow.
  vec2 q = vPlan * 0.16 + uTime * vec2(0.01, 0.004) * (1.0 + 3.0 * uChurn);
  float fine = fbm(q);
  float ahead = fbm(q + normalize(uSunDir.xz + 1e-4) * 0.12);
  float lit = clamp(0.55 + (fine - ahead) * 3.5, 0.0, 1.0);
  float body = clamp(vHeight * 0.8 + fine * 0.45 - 0.15, 0.0, 1.0);
  vec3 col = mix(uShade, uLit, clamp(body * 0.6 + lit * 0.55 * (0.4 + 0.6 * uSunDir.y + 0.4), 0.0, 1.0));
  // Low sun: a path of light across the cloud toward it.
  vec3 view = vec3(vPlan.x - uEye.x, 0.0, vPlan.y - uEye.z);
  float dist = length(view.xz);
  vec2 toSun = normalize(uSunDir.xz + 1e-4);
  float along = max(dot(view.xz / max(dist, 1e-3), toSun), 0.0);
  float a2 = along * along; float a8 = a2 * a2; a8 *= a8;
  col += uSunColor * a8 * (1.0 - uSunDir.y) * 0.55 * uSunGlow * (0.6 + 0.4 * lit);
  col += uFlash * vec3(0.55, 0.6, 0.7) * body;
  // Far off, the cloud melts into the sky at the horizon.
  float haze = smoothstep(12.0, ${(SIZE * 0.47).toFixed(1)}, dist);
  col = mix(col, uHorizon, haze);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/** A sea of cloud to the horizon, below the ridge; it travels with the visitor, its billows stay put. */
export function CloudSea() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          uOffset: { value: new THREE.Vector2() },
          uEye: { value: new THREE.Vector3() },
          uSunDir: { value: new THREE.Vector3(0, 1, 0) },
          uSunColor: { value: new THREE.Color() },
          uLit: { value: new THREE.Color() },
          uShade: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uTime: { value: 0 },
          uChurn: { value: 0 },
          uFlash: { value: 0 },
          uSunGlow: { value: 1 },
        },
        fog: false,
      }),
    [],
  );
  const geometry = useMemo(() => new THREE.PlaneGeometry(SIZE, SIZE, 220, 220), []);
  useEffect(() => () => (material.dispose(), geometry.dispose()), [material, geometry]);
  const mesh = useRef<THREE.Mesh>(null);
  const eye = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, delta) => {
    const u = material.uniforms;
    if (!mesh.current?.parent) return;
    mesh.current.parent.worldToLocal(eye.copy(camera.position));
    // Snap the travel to the grid spacing so the billows never swim.
    const step = SIZE / 220;
    const ox = Math.round(eye.x / step) * step;
    const oz = Math.round(eye.z / step) * step;
    mesh.current.position.set(ox, SEA_LEVEL, oz);
    u.uOffset.value.set(ox, oz);
    u.uEye.value.copy(eye);
    u.uSunDir.value.copy(WEATHER.sunDir);
    u.uSunColor.value.copy(WEATHER.sunColor);
    u.uLit.value.copy(WEATHER.seaLit);
    u.uShade.value.copy(WEATHER.seaShade);
    u.uHorizon.value.copy(WEATHER.horizon);
    u.uChurn.value = WEATHER.churn;
    u.uFlash.value = WEATHER.flash;
    u.uSunGlow.value = WEATHER.sunGlow;
    u.uTime.value += delta;
  });
  return <mesh ref={mesh} geometry={geometry} material={material} rotation-x={-Math.PI / 2} frustumCulled={false} userData={{ bake: 'skip' }} />;
}

const mistFragment = /* glsl */ `
uniform vec2 uOffset;
uniform vec3 uColor;
uniform float uTime;
uniform float uChurn;
uniform float uStrength;
uniform float uBase;
varying vec2 vPlan;
${NOISE_GLSL}
void main() {
  vec2 p = vPlan * 0.07 + uTime * vec2(0.012, 0.005) * (1.0 + 3.0 * uChurn);
  float n = fbm(p + fbm(p * 0.5 + 3.0));
  float a = uBase + smoothstep(0.4, 0.8, n) * uStrength;
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`;

const mistVertex = /* glsl */ `
uniform vec2 uOffset;
varying vec2 vPlan;
void main() {
  vPlan = vec2(position.x, -position.y) + uOffset;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * A thin veil of drifting mist just over the cloud tops: it softens where
 * the far ridges go down into the cloud, so they never stand in a hard shoreline.
 */
export function Mist({ height = 1.6, strength = 0.4, base = 0 }: { height?: number; strength?: number; /** Even veil under the drifting patches, 0 … 1. */ base?: number }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: mistVertex,
        fragmentShader: mistFragment,
        uniforms: {
          uOffset: { value: new THREE.Vector2() },
          uColor: { value: new THREE.Color() },
          uTime: { value: 0 },
          uChurn: { value: 0 },
          uStrength: { value: strength },
          uBase: { value: base },
        },
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    [strength, base],
  );
  const geometry = useMemo(() => new THREE.PlaneGeometry(SIZE, SIZE, 1, 1), []);
  useEffect(() => () => (material.dispose(), geometry.dispose()), [material, geometry]);
  const mesh = useRef<THREE.Mesh>(null);
  const eye = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, delta) => {
    if (!mesh.current?.parent) return;
    mesh.current.parent.worldToLocal(eye.copy(camera.position));
    mesh.current.position.set(eye.x, SEA_LEVEL + height, eye.z);
    const u = material.uniforms;
    u.uOffset.value.set(eye.x, eye.z);
    u.uColor.value.copy(WEATHER.seaLit).lerp(WEATHER.horizon, 0.5);
    u.uChurn.value = WEATHER.churn;
    u.uTime.value += delta;
  });
  return <mesh ref={mesh} geometry={geometry} material={material} rotation-x={-Math.PI / 2} frustumCulled={false} renderOrder={2} userData={{ bake: 'skip' }} />;
}

/**
 * Where rock goes down into the cloud: a few even veils stacked over the
 * cloud tops, so a cliff or a tower fades into it over metres instead of
 * meeting it in a line.
 */
export function CloudVeil() {
  // Many thin veils rather than a few thick ones: where a tower crosses them, no single step shows.
  return (
    <>
      {[0.25, 0.55, 0.85, 1.15, 1.5, 1.85, 2.25, 2.7, 3.2].map((h, i, all) => (
        <Mist key={h} height={h} strength={0.12 + 0.1 * (i % 3)} base={0.09 * (1 - i / all.length)} />
      ))}
      <Mist height={3.8} strength={0.2} />
    </>
  );
}
