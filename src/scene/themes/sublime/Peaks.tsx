import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { SEA_LEVEL } from './CloudSea';
import { meltIntoCloud } from './lowFog';
import { fbm2, noise2 } from './terrain';

/** Ring of mountains round the ridge, local plan: centre, inner and outer radius, metres. */
const CENTER: [number, number] = [1, -18];
const INNER = 24;
const OUTER = 56;

/** Sharp crests: folded noise, so ridgelines run as lines instead of blobs. */
function ridged(x: number, z: number) {
  let s = 0;
  let a = 0.5;
  let norm = 0;
  for (let i = 0; i < 5; i++) {
    const n = 1 - Math.abs(noise2(x, z) * 2 - 1);
    s += a * n * n;
    norm += a;
    x = x * 2.1 + 5.3;
    z = z * 2.1 - 3.1;
    a *= 0.5;
  }
  return s / norm;
}

/** How high the range stands in each direction (local azimuth, 0 = −z, toward +x). */
function amplitude(az: number) {
  const north = Math.max(0, Math.cos(az)); // behind the Wanderer: kept low, so the fog lies open as in the painting
  const east = Math.max(0, Math.sin(az)); // behind the raft: low, drowned
  const west = Math.max(0, -Math.sin(az)); // into the sunset
  return 15 - 5 * north - 3 * east + 4 * west + 7 * (fbm2(az * 1.3, 4.2, 2) - 0.5);
}

/**
 * Landmarks of Friedrich's view, seen beyond the summit: a cone of a
 * mountain ahead and a flat-topped table mountain off to the right,
 * standing out of the fog as they do behind the Wanderer. Local plan centre,
 * radius, height above the cloud tops, and whether the top is cut flat.
 */
const LANDMARKS = [
  { at: [-3, -71] as const, r: 16, h: 10, flat: false },
  { at: [19, -62] as const, r: 6, h: 7, flat: true },
];

function landmarks(x: number, z: number) {
  let y = -Infinity;
  for (const l of LANDMARKS) {
    // An uneven outline: buttresses and bays round the foot, not a turned shape.
    const ang = Math.atan2(z - l.at[1], x - l.at[0]);
    const d = Math.hypot(x - l.at[0], z - l.at[1]) / (l.r * (0.75 + 0.5 * fbm2(Math.cos(ang) * 1.8 + l.at[0], Math.sin(ang) * 1.8, 3)));
    if (d >= 1.6) continue;
    const rough = 0.85 + 0.3 * fbm2(x * 0.25, z * 0.25, 3);
    const shape = l.flat
      ? // A sheer-sided table: flat on top, steep walls, a skirt of scree.
        Math.min(1, THREE.MathUtils.smoothstep(1.15 - d, 0, 0.25)) * 0.85 + 0.15 * Math.max(0, 1 - d / 1.6)
      : // Gullied flanks: folded noise cuts ribs and ravines down the cone.
        (Math.max(0, 1 - d) ** 1.35 + 0.08 * Math.max(0, 1.6 - d)) * (0.7 + 0.55 * ridged(x * 0.12 + 3, z * 0.12 - 8));
    y = Math.max(y, SEA_LEVEL - 2 + (l.h + 2) * shape * rough);
  }
  return y;
}

/**
 * Far mountains: one ring of rock around the summit, mostly drowned in the
 * cloud, so only crests and ridgelines stand out of it, greyer and fainter
 * with distance in the scene fog.
 */
export function Peaks() {
  const geometry = useMemo(() => {
    const SEG_A = 540;
    const SEG_R = 80;
    const positions = new Float32Array((SEG_A + 1) * (SEG_R + 1) * 3);
    const colors = new Float32Array(positions.length);
    const rock = new THREE.Color('#58606a');
    const pale = new THREE.Color('#8d949c');
    const c = new THREE.Color();
    for (let i = 0; i <= SEG_A; i++) {
      const az = (i / SEG_A) * Math.PI * 2;
      const amp = amplitude(az);
      for (let j = 0; j <= SEG_R; j++) {
        const r = INNER + (OUTER - INNER) * (j / SEG_R);
        const x = CENTER[0] + Math.sin(az) * r;
        const z = CENTER[1] - Math.cos(az) * r;
        const rise = THREE.MathUtils.smoothstep(r, INNER, INNER + 16);
        const h = ridged(x * 0.04 + 7, z * 0.04 - 2);
        const y = Math.max(SEA_LEVEL - 10 + amp * rise * (0.25 + h), landmarks(x, z));
        const k = i * (SEG_R + 1) + j;
        positions.set([x, y, z], k * 3);
        c.copy(rock).lerp(pale, THREE.MathUtils.smoothstep(h, 0.55, 0.85) * 0.6);
        colors.set([c.r, c.g, c.b], k * 3);
      }
    }
    const index: number[] = [];
    for (let i = 0; i < SEG_A; i++) {
      for (let j = 0; j < SEG_R; j++) {
        const a = i * (SEG_R + 1) + j;
        const b = a + SEG_R + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }, []);
  const material = useMemo(() => meltIntoCloud(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), 7, 3.9, { near: 16, far: 55, amount: 0.72 }), []);
  useEffect(() => () => (material.dispose(), geometry.dispose()), [material, geometry]);
  return <mesh geometry={geometry} material={material} userData={{ bake: 'skip' }} />;
}
