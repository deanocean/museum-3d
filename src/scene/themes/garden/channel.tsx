import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { GARDEN } from '../../../content/rooms/garden';
import type { Vec2 } from '../../../content/types';
import { DAY, MIST } from './daylight';

/** The boat's way up the channel and across to the jetty (GARDEN.ferry), room-local, y = 0. */
export const ROUTE = new THREE.CatmullRomCurve3(
  GARDEN.ferry.route.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  false,
  'centripetal',
);
export const ROUTE_LENGTH = ROUTE.getLength();

/** Points along it every `step` metres (room-local x, z), for clearing lilies out of the boat's way. */
export function routeSamples(step = 0.4): Vec2[] {
  const n = Math.ceil(ROUTE_LENGTH / step);
  return Array.from({ length: n + 1 }, (_, i) => {
    const p = ROUTE.getPointAt(i / n);
    return [p.x, p.z] as Vec2;
  });
}

/**
 * A bank of mist lying at the channel's mouth: looking back from the pond the
 * way out leads into it. Soft billows, thick low down and thinning upward, in
 * the mist's own colour; a sheet the visitor comes close to melts away rather
 * than show its edge.
 */
const BANK_VERTEX = /* glsl */ `
varying vec2 vUv;
varying float vDist;
varying vec3 vView;
varying vec3 vNormal;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;
  vView = -mv.xyz;
  vNormal = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}`;
const BANK_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uSeed;
uniform float uAlpha;
varying vec2 vUv;
varying float vDist;
varying vec3 vView;
varying vec3 vNormal;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  // Seen edge-on a sheet would show as a pale streak: it fades as it turns away (per pixel: a wide sheet turns a lot across the view).
  float facing = abs(dot(normalize(vNormal), normalize(vView)));
  vec2 p = vUv * vec2(9.0, 2.6) + vec2(uSeed, 0.0);
  float n = noise(p + vec2(uTime * 0.04, 0.0)) * 0.6 + noise(p * 2.3 - vec2(uTime * 0.03, uSeed)) * 0.4;
  float body = smoothstep(1.02, 0.3, vUv.y + (n - 0.5) * 0.5);
  float sides = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
  float a = uAlpha * body * sides * (0.65 + 0.5 * n) * smoothstep(0.6, 2.2, vDist) * smoothstep(0.12, 0.45, facing);
  gl_FragColor = vec4(uColor * (1.02 + 0.06 * n), clamp(a, 0.0, 1.0));
  #include <colorspace_fragment>
}`;

export function MistBank() {
  const sheets = useMemo(
    () =>
      [4.6, 5.1, 5.6].map((z, i) => {
        const m = new THREE.ShaderMaterial({
          vertexShader: BANK_VERTEX,
          fragmentShader: BANK_FRAGMENT,
          uniforms: {
            uColor: { value: new THREE.Color() },
            uTime: { value: 0 },
            uSeed: { value: 11 + i * 3.7 },
            uAlpha: { value: 0 },
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
        });
        // Only the channel's width (its banks rise either side): wider, a sheet would cut a hard line into the grass.
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.2), m);
        mesh.position.set(-0.1 + i * 0.08, GARDEN.waterY + 2.1, z);
        mesh.renderOrder = 5 + i;
        mesh.userData.bake = 'skip';
        return mesh;
      }),
    [],
  );
  useEffect(() => () => sheets.forEach((m) => (m.material as THREE.Material).dispose()), [sheets]);
  useFrame((_, dt) => {
    // The boat passes through here in the thick of the mist, where there are no sheets to pass through.
    const alpha = 0.38 * Math.min(1, MIST.clear * 4);
    for (const mesh of sheets) {
      mesh.visible = alpha > 0.01;
      const u = (mesh.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value += dt;
      // The mist's colour as it is now, a shade lighter: a bank of it is denser, so brighter in the morning light.
      u.uColor.value.copy(DAY.haze).multiplyScalar(1.04);
      u.uAlpha.value = alpha;
    }
  });
  return (
    <>
      {sheets.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
    </>
  );
}
