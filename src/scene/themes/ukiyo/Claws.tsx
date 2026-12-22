import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../../../state/store';
import { SEA } from './FarWorld';
import { SEA_CLOCK, swellGlsl } from './swell';

/**
 * The claws of the great waves: where a roller (swell.ts) is big enough to break, its lip is thrown
 * forward into fingers of foam, each bending over and hooked at the tip, as Hokusai cuts them. They
 * are modelled, not painted on the sea, so they stand out over the hollow and break the crest's
 * outline; printed flat (paper white, a pale blue block underneath) with the key block's ink round them.
 *
 * Every claw has a fixed place along the crests and rides whichever wave is passing: the vertex
 * shader finds that wave's crest there, and the claw grows and sinks with the wave's height.
 */

/** Crests in sight at once, claws along each, and the stretch of crest they cover (metres along it). */
const CRESTS = 4;
const SLOTS = 240;
const ALONG = [-66, 40] as const;

const vertex = /* glsl */ `
  attribute vec4 aSlot;   // which crest, metres along it, seed, row (0 on the lip, 1 below it)
  uniform float uTime;
  uniform float uSea;
  varying vec3 vN;
  ${swellGlsl}
  void main() {
    float along = aSlot.y;
    float clock = uTime * 0.105;
    float id = floor(-3.0 - clock) + aSlot.x;
    float r1 = swHash(id * 13.7 + aSlot.z * 91.0);
    float r2 = swHash(id * 5.3 + aSlot.z * 57.0 + 4.0);
    float r3 = swHash(id * 7.9 + aSlot.z * 23.0 + 9.0);
    // The crest of that wave at this place along it (swWave turned round), or a step down its front.
    float u = 0.6 + mix(0.008, 0.016 + 0.014 * r3, aSlot.w);
    vec2 p = SW_DIR * 27.0 * (id + u + clock - 0.7 * swNoise1(along * 0.03)) + vec2(-SW_DIR.y, SW_DIR.x) * along;
    vec3 root = vec3(p.x, uSea, p.y) + swell(p, uTime);
    float a = swWave(p, uTime).z;
    // In bunches: long claws together, then a stretch of short ones.
    float bunch = 0.45 + 0.75 * smoothstep(0.25, 0.75, swNoise1(along * 0.21 + id * 3.1));
    float size = smoothstep(1.8, 5.5, a) * bunch * (0.7 + 0.9 * r1 * r1) * mix(2.1, 1.5, aSlot.w);
    // The sea is flat again toward the rim of the world.
    size *= 1.0 - smoothstep(52.0, 60.0, length((modelMatrix * vec4(root, 1.0)).xz - cameraPosition.xz));
    // Forward with the wave, each turned a little its own way, nodding as it falls.
    float yaw = (r2 - 0.5) * 1.9;
    vec2 f = SW_DIR * cos(yaw) + vec2(-SW_DIR.y, SW_DIR.x) * sin(yaw);
    vec2 s = vec2(-f.y, f.x);
    float nod = -0.15 + 0.5 * (r3 - 0.5) + 0.12 * sin(uTime * 1.1 + r1 * 6.3);
    vec3 q = vec3(position.x * cos(nod) - position.y * sin(nod), position.x * sin(nod) + position.y * cos(nod), position.z);
    vec3 n = vec3(normal.x * cos(nod) - normal.y * sin(nod), normal.x * sin(nod) + normal.y * cos(nod), normal.z);
    vN = vec3(f.x * n.x + s.x * n.z, n.y, f.y * n.x + s.y * n.z);
    vec3 at = root + size * vec3(f.x * q.x + s.x * q.z, q.y, f.y * q.x + s.y * q.z);
    gl_Position = size < 0.05 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(at, 1.0);
  }
`;
const fragment = /* glsl */ `
  uniform vec3 uFoam;
  uniform vec3 uUnder;
  varying vec3 vN;
  void main() {
    vec3 n = normalize(vN);
    gl_FragColor = vec4(mix(uUnder, uFoam, smoothstep(-0.5, -0.42, n.y)), 1.0);
  }
`;

/** One claw, about a metre long: x forward, y up, z along the crest. A stem bending over, and hooked fingers off it. */
function clawGeometry() {
  const pos: number[] = [];
  const idx: number[] = [];
  type P = THREE.Vector3;
  /** A finger from `at`, setting out at `up` radians, bending down by `curl` in all, turned `side` round the upright and `twist` further by its tip. */
  const finger = (at: P, up: number, curl: number, side0: number, twist: number, len: number, r0: number, n: number, sides: number) => {
    const pts: P[] = [at.clone()];
    const angles: number[] = [];
    const sides_: number[] = [];
    let th = up;
    for (let i = 1; i <= n; i++) {
      // It bends more and more toward the tip.
      th -= (curl * 2 * i) / (n * (n + 1));
      angles.push(th);
      const side = side0 + twist * (i / n) * (i / n);
      sides_.push(side);
      const d = new THREE.Vector3(Math.cos(th) * Math.cos(side), Math.sin(th), Math.cos(th) * Math.sin(side));
      pts.push(pts[i - 1].clone().addScaledVector(d, (len / n) * (1.25 - (0.5 * i) / n)));
    }
    const base = pos.length / 3;
    pts.forEach((p, i) => {
      const th_ = angles[Math.min(i, n - 1)];
      const side = sides_[Math.min(i, n - 1)];
      const across = new THREE.Vector3(-Math.sin(side), 0, Math.cos(side));
      const nrm = new THREE.Vector3(-Math.sin(th_) * Math.cos(side), Math.cos(th_), -Math.sin(th_) * Math.sin(side));
      const r = i === n ? 0.004 : r0 * (1 - 0.72 * (i / n));
      for (let k = 0; k < sides; k++) {
        const a = (2 * Math.PI * k) / sides;
        const v = p.clone().addScaledVector(nrm, Math.cos(a) * r).addScaledVector(across, Math.sin(a) * r * 1.25);
        pos.push(v.x, v.y, v.z);
      }
    });
    for (let i = 0; i < n; i++)
      for (let k = 0; k < sides; k++) {
        const a = base + i * sides + k;
        const b = base + i * sides + ((k + 1) % sides);
        idx.push(a, b, a + sides, b, b + sides, a + sides);
      }
    return { pts, angles };
  };
  const stem = finger(new THREE.Vector3(-0.2, -0.08, 0), 0.55, 2.3, 0, 0.35, 1.15, 0.135, 6, 5);
  // Seen from in front each finger goes out to its side, falls, and hooks back in: his claws.
  for (const [i, side, twist, len, r, more] of [
    [1, 1.15, 1.7, 0.85, 0.085, 0.3],
    [2, -1.2, -1.6, 0.75, 0.08, 0.5],
    [3, 0.8, 1.9, 0.7, 0.07, 0.5],
    [3, -0.7, -1.9, 0.62, 0.068, 0.4],
    [5, 1.0, 1.5, 0.45, 0.05, 0.6],
  ] as const)
    finger(stem.pts[i], stem.angles[i - 1] + more, 2.5, side, twist, len, r, 5, 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function Claws() {
  const { geometry, material } = useMemo(() => {
    const claw = clawGeometry();
    const g = new THREE.InstancedBufferGeometry();
    g.index = claw.index;
    g.setAttribute('position', claw.getAttribute('position'));
    g.setAttribute('normal', claw.getAttribute('normal'));
    const slots = new Float32Array(CRESTS * SLOTS * 4);
    const rand = (i: number) => {
      const s = Math.sin((i + 7) * 12.9898) * 43758.5453;
      return s - Math.floor(s);
    };
    // Scattered in order, so that drawing only the first of them (low quality) thins them evenly.
    for (let j = 0; j < SLOTS; j++)
      for (let c = 0; c < CRESTS; c++) {
        const i = (j * 97) % SLOTS;
        const k = (j * CRESTS + c) * 4;
        slots[k] = c;
        slots[k + 1] = ALONG[0] + ((ALONG[1] - ALONG[0]) * (i + 0.8 * rand(i))) / SLOTS;
        slots[k + 2] = rand(i + 1000);
        slots[k + 3] = i % 5 < 2 ? 1 : 0;
      }
    g.setAttribute('aSlot', new THREE.InstancedBufferAttribute(slots, 4));
    g.instanceCount = CRESTS * SLOTS;
    const m = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        uTime: { value: 0 },
        uSea: { value: SEA },
        uFoam: { value: new THREE.Color('#f1ecdf') },
        uUnder: { value: new THREE.Color('#b9cfdb') },
      },
      side: THREE.DoubleSide,
      fog: false,
    });
    return { geometry: g, material: m };
  }, []);
  useEffect(() => () => (geometry.dispose(), material.dispose()), [geometry, material]);
  // On a phone or a slow machine, half as many.
  const quality = useMuseum((s) => s.quality);
  useEffect(() => {
    geometry.instanceCount = CRESTS * (quality === 'high' ? SLOTS : SLOTS / 2);
  }, [geometry, quality]);
  useFrame(() => {
    material.uniforms.uTime.value = SEA_CLOCK.t;
  });
  return <mesh geometry={geometry} material={material} frustumCulled={false} userData={{ bake: 'skip' }} />;
}
