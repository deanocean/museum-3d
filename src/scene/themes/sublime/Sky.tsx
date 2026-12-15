import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { NOISE_GLSL } from './noise.glsl';
import { BOLT, WEATHER } from './weather';

/** Inside the camera's far plane (80 m) from wherever the visitor stands: the dome travels with them. */
export const SKY_RADIUS = 72;

const vertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragment = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform float uSunGlow;
uniform float uCover;
uniform float uTime;
uniform float uFlash;
uniform float uStorm;
uniform vec3 uBoltDir;
varying vec3 vDir;
${NOISE_GLSL}
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, sqrt(h) * (1.0 - 0.25 * h));
  float sd = max(dot(d, uSunDir), 0.0);
  float sd2 = sd * sd;
  float sd8 = sd2 * sd2; sd8 *= sd8;
  float sd64 = sd8 * sd8; sd64 *= sd64; sd64 *= sd64;
  // Glow round the sun, and its disc (hidden by thick cloud).
  col += uSunColor * (sd8 * 0.45 * uSunGlow + sd64 * 0.5 * uSunGlow);
  // A band of light along the horizon on the sun's side.
  col += uSunColor * 0.25 * uSunGlow * sd2 * (1.0 - h) * (1.0 - h);

  // Clouds: a flat deck high overhead, seen in perspective.
  vec2 p = d.xz / (d.y + 0.08) * 0.9 + uTime * vec2(0.012, 0.005) * (1.0 + 2.5 * uStorm);
  float n = fbm(p * 1.2 + fbm(p * 0.7 + uTime * 0.01) * 0.8 * uStorm);
  float c = smoothstep(1.0 - uCover - 0.12, 1.0 - uCover + 0.3, n);
  float shade = clamp(0.25 + 0.75 * fbm(p * 2.3 + 4.1) - 0.35 * c + sd8 * 0.6, 0.0, 1.0);
  vec3 cloud = mix(uCloudShade, uCloudLit, shade);
  // Rims lit through by the sun.
  cloud += uSunColor * sd8 * (1.0 - c) * 0.9 * uSunGlow;
  float disc = smoothstep(0.9994, 0.99965, sd) * (1.0 - c);
  col = mix(col, cloud, c * smoothstep(-0.02, 0.1, d.y));
  col += uSunColor * disc * 6.0;
  // Lightning lights the cloud from inside, brightest round the strike.
  float nearBolt = exp(-(1.0 - dot(d, uBoltDir)) * 9.0);
  col += uFlash * vec3(0.8, 0.84, 1.0) * (0.08 + 0.9 * nearBolt) * (0.3 + 1.1 * c * fbm(p * 1.7 + 9.0));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/** Sky dome following the visitor; clouds, sun and lightning all from the shared weather. */
export function Sky() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          uZenith: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uSunDir: { value: new THREE.Vector3(0, 1, 0) },
          uSunColor: { value: new THREE.Color() },
          uCloudLit: { value: new THREE.Color() },
          uCloudShade: { value: new THREE.Color() },
          uSunGlow: { value: 1 },
          uCover: { value: 0.3 },
          uTime: { value: 0 },
          uFlash: { value: 0 },
          uStorm: { value: 0 },
          uBoltDir: { value: BOLT.dir },
        },
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  const mesh = useRef<THREE.Mesh>(null);
  const eye = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, delta) => {
    const u = material.uniforms;
    u.uZenith.value.copy(WEATHER.zenith);
    u.uHorizon.value.copy(WEATHER.horizon);
    u.uSunDir.value.copy(WEATHER.sunDir);
    u.uSunColor.value.copy(WEATHER.sunColor);
    u.uCloudLit.value.copy(WEATHER.cloudLit);
    u.uCloudShade.value.copy(WEATHER.cloudShade);
    u.uSunGlow.value = WEATHER.sunGlow;
    u.uCover.value = WEATHER.cover;
    u.uStorm.value = WEATHER.storm;
    u.uFlash.value = WEATHER.flash;
    u.uTime.value += delta;
    if (mesh.current?.parent) {
      mesh.current.parent.worldToLocal(eye.copy(camera.position));
      mesh.current.position.copy(eye);
    }
  });
  return (
    <mesh ref={mesh} material={material} renderOrder={-10} frustumCulled={false} userData={{ bake: 'skip' }}>
      <sphereGeometry args={[SKY_RADIUS, 64, 32]} />
    </mesh>
  );
}
