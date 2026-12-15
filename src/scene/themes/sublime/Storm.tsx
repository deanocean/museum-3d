import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SEA_LEVEL } from './CloudSea';
import { rng } from './terrain';
import { BOLT, WEATHER } from './weather';

/** One jagged channel from the cloud base down into the cloud sea, with a few forks: ribbons in the plane facing the visitor. */
function boltGeometry(seed: number, from: THREE.Vector3, to: THREE.Vector3, facing: THREE.Vector3, width: number) {
  const random = rng(seed);
  const positions: number[] = [];
  const alphas: number[] = [];
  const across: number[] = [];
  const side = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(to, from).normalize(), facing).normalize();
  const channel = (a: THREE.Vector3, b: THREE.Vector3, width: number, depth: number, brightness: number) => {
    const steps = 34 + Math.floor(random() * 14);
    const pts: THREE.Vector3[] = [a.clone()];
    const len = a.distanceTo(b);
    // A random walk about the straight line, pulled back toward it: kinks at every scale.
    let off = 0;
    let drift = 0;
    for (let i = 1; i < steps; i++) {
      drift = drift * 0.5 + (random() - 0.5) * len * 0.035;
      off = off * 0.88 + drift;
      const p = a.clone().lerp(b, (i + (random() - 0.5) * 0.6) / steps);
      p.addScaledVector(side, off);
      pts.push(p);
    }
    pts.push(b.clone());
    for (let i = 0; i < pts.length - 1; i++) {
      const w0 = width * (1 - (i / pts.length) * 0.5);
      const w1 = width * (1 - ((i + 1) / pts.length) * 0.5);
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const quad = [
        p0.clone().addScaledVector(side, -w0),
        p0.clone().addScaledVector(side, w0),
        p1.clone().addScaledVector(side, -w1),
        p1.clone().addScaledVector(side, w1),
      ];
      for (const k of [0, 2, 1, 1, 2, 3]) {
        positions.push(quad[k].x, quad[k].y, quad[k].z);
        alphas.push(brightness);
        across.push(k === 0 || k === 2 ? -1 : 1);
      }
      // Forks: shorter channels branching off, downward and outward.
      if (depth < 2 && i > 3 && random() < 0.07) {
        const forkEnd = p0.clone().addScaledVector(side, (random() - 0.5) * len * 0.45);
        forkEnd.y -= len * (0.12 + random() * 0.22);
        channel(p0, forkEnd, width * 0.55, depth + 1, brightness * 0.55);
      }
    }
  };
  channel(from, to, width, 0, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('alpha', new THREE.Float32BufferAttribute(alphas, 1));
  g.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
  return g;
}

const boltVertex = /* glsl */ `
attribute float alpha;
attribute float across;
varying float vAlpha;
varying float vAcross;
void main() {
  vAlpha = alpha;
  vAcross = across;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const boltFragment = /* glsl */ `
uniform float uFlash;
uniform vec3 uColor;
varying float vAlpha;
varying float vAcross;
void main() {
  // Bright down the middle, nothing at the ribbon's edges.
  float core = 1.0 - abs(vAcross);
  core *= core;
  gl_FragColor = vec4(uColor * 3.0, clamp(uFlash * vAlpha * 1.8 * core, 0.0, 1.0));
}
`;

/** Visible lightning: the channel hangs in the sky for the flicker of each strike, with a faint glow round it. */
function Lightning() {
  const group = useRef<THREE.Group>(null);
  const seen = useRef(-1);
  const materials = useMemo(
    () =>
      [1, 0.22].map(
        (k) =>
          new THREE.ShaderMaterial({
            vertexShader: boltVertex,
            fragmentShader: boltFragment,
            uniforms: { uFlash: { value: 0 }, uColor: { value: new THREE.Color('#dfe6ff').multiplyScalar(k) } },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            fog: false,
            side: THREE.DoubleSide,
          }),
      ),
    [],
  );
  const meshes = useMemo(() => materials.map((m) => new THREE.Mesh(new THREE.BufferGeometry(), m)), [materials]);
  const eye = useMemo(() => new THREE.Vector3(), []);
  useEffect(
    () => () => {
      materials.forEach((m) => m.dispose());
      meshes.forEach((m) => m.geometry.dispose());
    },
    [materials, meshes],
  );
  useFrame(({ camera }) => {
    const g = group.current;
    if (!g?.parent) return;
    if (BOLT.seed !== seen.current) {
      seen.current = BOLT.seed;
      g.parent.worldToLocal(eye.copy(camera.position));
      const a = THREE.MathUtils.degToRad(BOLT.az);
      const dir = new THREE.Vector3(Math.sin(a), 0, -Math.cos(a));
      const ground = eye.clone().addScaledVector(dir, BOLT.dist);
      const from = ground.clone().setY(eye.y + 22 + BOLT.dist * 0.15);
      from.addScaledVector(dir.clone().cross(new THREE.Vector3(0, 1, 0)), (Math.random() - 0.5) * 10);
      ground.y = SEA_LEVEL + 0.5;
      const facing = dir.clone().negate();
      // The channel, and its glow: the same path (same seed), drawn wide and faint.
      meshes.forEach((m, i) => {
        m.geometry.dispose();
        m.geometry = boltGeometry(BOLT.seed, from, ground, facing, i === 0 ? 0.16 : 1.6);
      });
    }
    for (const m of materials) m.uniforms.uFlash.value = WEATHER.flash;
    g.visible = WEATHER.flash > 0.01;
  });
  return (
    <group ref={group} userData={{ bake: 'skip' }}>
      {meshes.map((m, i) => (
        <primitive key={i} object={m} renderOrder={1} frustumCulled={false} />
      ))}
    </group>
  );
}

const RAIN_BOX = new THREE.Vector3(18, 12, 18);
const DROPS = 2200;

const rainVertex = /* glsl */ `
attribute float tail;
uniform vec3 uEye;
uniform vec3 uBox;
uniform float uTime;
uniform vec2 uWind;
varying float vTail;
void main() {
  vTail = tail;
  // Each drop falls through the box round the eye and wraps; the wind slants it.
  vec3 p = position;
  float fall = uTime * 9.0;
  p.y = mod(p.y - fall, uBox.y);
  p.xz = mod(p.xz + uWind * uTime - uEye.xz + uBox.xz * 0.5, uBox.xz);
  vec3 world = vec3(p.x - uBox.x * 0.5 + uEye.x, p.y - uBox.y * 0.5 + uEye.y, p.z - uBox.z * 0.5 + uEye.z);
  // The streak: the tail trails up and upwind of the head.
  world += tail * vec3(-uWind.x * 0.06, 0.55, -uWind.y * 0.06);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
}
`;
const rainFragment = /* glsl */ `
uniform float uAlpha;
uniform vec3 uColor;
varying float vTail;
void main() {
  gl_FragColor = vec4(uColor, uAlpha * (1.0 - vTail * 0.7));
  #include <colorspace_fragment>
}
`;

/** Rain in the storm: streaks driven slantwise round the visitor, only while the storm holds. */
function Rain() {
  const geometry = useMemo(() => {
    const random = rng(99);
    const pos = new Float32Array(DROPS * 6);
    const tail = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const x = random() * RAIN_BOX.x;
      const y = random() * RAIN_BOX.y;
      const z = random() * RAIN_BOX.z;
      pos.set([x, y, z, x, y, z], i * 6);
      tail.set([0, 1], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('tail', new THREE.BufferAttribute(tail, 1));
    return g;
  }, []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: rainVertex,
        fragmentShader: rainFragment,
        uniforms: {
          uEye: { value: new THREE.Vector3() },
          uBox: { value: RAIN_BOX },
          uTime: { value: 0 },
          uWind: { value: new THREE.Vector2(3.5, 1.2) },
          uAlpha: { value: 0 },
          uColor: { value: new THREE.Color('#aeb3b8') },
        },
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  useEffect(() => () => (geometry.dispose(), material.dispose()), [geometry, material]);
  const lines = useRef<THREE.LineSegments>(null);
  const eye = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, delta) => {
    const l = lines.current;
    if (!l?.parent) return;
    const k = THREE.MathUtils.smoothstep(WEATHER.storm, 0.35, 0.85);
    l.visible = k > 0.01;
    if (!l.visible) return;
    l.parent.worldToLocal(eye.copy(camera.position));
    const u = material.uniforms;
    u.uEye.value.copy(eye);
    u.uTime.value += delta;
    u.uAlpha.value = k * (0.14 + WEATHER.flash * 0.3);
  });
  return <lineSegments ref={lines} geometry={geometry} material={material} frustumCulled={false} renderOrder={3} userData={{ bake: 'skip' }} />;
}

/** The storm's own visible weather, beyond what the sky and cloud do: lightning and rain. */
export function Storm() {
  return (
    <>
      <Lightning />
      <Rain />
    </>
  );
}
