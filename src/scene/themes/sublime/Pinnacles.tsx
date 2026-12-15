import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { scannedMaterial } from '../../../lib/scannedMaterial';
import { SEA_LEVEL } from './CloudSea';
import { meltIntoCloud } from './lowFog';
import { fbm2, noise2, rng } from './terrain';

/**
 * Sandstone towers standing up out of the cloud round the ridge, as in
 * Friedrich's painting (the Elbe sandstone): stacked beds, each undercut at
 * its foot and shifted a little off the one below, split by vertical clefts,
 * with pines on their crowns. Placed by hand: a crowd of them before the
 * summit (the painting's own view), dark ones against the sunset in the west,
 * low drowned ones on the storm side, and a few close to the ridge for scale.
 *
 * [x, z, radius, height of the crown above the cloud tops], local plan, metres.
 */
export const TOWERS: readonly (readonly [number, number, number, number])[] = [
  // North, before the summit.
  [-13, -46, 2.0, 10],
  [-5.5, -51, 1.5, 7.5],
  [8.5, -47, 2.4, 12.5],
  [16, -55, 1.9, 7],
  [-20, -57, 1.7, 6],
  [2.5, -59, 2.5, 9],
  [-9, -63, 2.1, 5],
  // West, against the sun.
  [-15, -10, 1.6, 10.5],
  [-21, -20, 2.2, 12.5],
  [-13.5, -25, 1.3, 7],
  [-24, -3, 1.9, 8],
  // East, low in the storm.
  [17, -12, 1.9, 5],
  [21, -29, 2.3, 6],
  // Close by the ridge.
  [-10, -29, 1.4, 11],
  [9, -6, 1.2, 7.5],
  [11, -35, 1.6, 10],
  // South, seen looking back from the summit.
  [-10, 7, 1.8, 7.5],
  [11, 4, 2.0, 8.5],
];

/** Crown of each tower, local: [x, y, z, radius], for the pines. */
export const TOWER_CROWNS: readonly (readonly [number, number, number, number])[] = TOWERS.map(([x, z, r, above]) => [x, SEA_LEVEL + above, z, r * 0.62]);

const RADIAL = 44;
const RING = 0.22;

function towerGeometry(seed: number, r0: number, above: number) {
  const random = rng(seed);
  const bottom = SEA_LEVEL - 8;
  const top = SEA_LEVEL + above;
  const height = top - bottom;
  // Beds from the top down, 1.1 … 2.3 m thick, each shifted a little off the one below.
  const beds: { y0: number; y1: number; dx: number; dz: number; k: number }[] = [];
  for (let y = top; y > bottom; ) {
    const th = 1.1 + random() * 1.2;
    beds.push({ y0: y - th, y1: y, dx: (random() - 0.5) * r0 * 0.16, dz: (random() - 0.5) * r0 * 0.16, k: 0.9 + random() * 0.16 });
    y -= th;
  }
  const joints = Array.from({ length: 2 + Math.floor(random() * 3) }, () => ({ a: random() * Math.PI * 2, w: 0.05 + random() * 0.07, deep: 0.12 + random() * 0.18 }));
  const ellipse = 0.7 + random() * 0.45;
  const turn = random() * Math.PI;
  const rings = Math.ceil(height / RING);
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const light = new THREE.Color('#8a8175');
  const dark = new THREE.Color('#4a443d');
  const seam = new THREE.Color('#2f2b27');
  const c = new THREE.Color();
  const radiusAt = (a: number, y: number) => {
    const t = (y - bottom) / height;
    const bed = beds.find((b) => y >= b.y0 - 1e-6) ?? beds[beds.length - 1];
    const f = (y - bed.y0) / (bed.y1 - bed.y0);
    // Each bed stands sheer, undercut in a thin notch at its foot; the crown rounds off.
    const profile = 1 - 0.11 * (1 - THREE.MathUtils.smoothstep(f, 0.0, 0.14)) - 0.03 * THREE.MathUtils.smoothstep(f, 0.85, 1.0);
    let r = r0 * bed.k * profile * (1.08 - 0.22 * t) * (0.8 + 0.4 * fbm2(Math.cos(a) * 1.6 + seed, Math.sin(a) * 1.6 + y * 0.12, 3));
    for (const j of joints) {
      const da = Math.atan2(Math.sin(a - j.a), Math.cos(a - j.a));
      r *= 1 - j.deep * Math.exp(-((da / j.w) ** 2));
    }
    const crown = THREE.MathUtils.smoothstep(y, top - 0.5, top + 0.05);
    return { r: r * (1 - 0.35 * crown * crown), bed, f };
  };
  for (let i = 0; i <= rings; i++) {
    const y = Math.min(top, bottom + i * RING);
    for (let s = 0; s <= RADIAL; s++) {
      const a = (s / RADIAL) * Math.PI * 2;
      const { r, bed, f } = radiusAt(a, y);
      const ex = Math.cos(a) * r;
      const ez = Math.sin(a) * r * ellipse;
      const x = ex * Math.cos(turn) - ez * Math.sin(turn) + bed.dx;
      const z = ex * Math.sin(turn) + ez * Math.cos(turn) + bed.dz;
      positions.push(x, y + (i === rings ? (noise2(x * 1.5, z * 1.5) - 0.5) * 0.25 : 0), z);
      uvs.push((a * r0) / 1, y);
      const tone = noise2(bed.y0 * 3.1 + seed, 0.5);
      c.copy(dark).lerp(light, 0.35 + 0.45 * tone);
      c.lerp(seam, (1 - THREE.MathUtils.smoothstep(f, 0, 0.1)) * 0.65);
      // Streaks down the faces.
      c.multiplyScalar(0.8 + 0.25 * THREE.MathUtils.smoothstep(noise2(a * 9 + seed, y * 0.1), 0.3, 0.7));
      colors.push(c.r, c.g, c.b);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < rings; i++) {
    for (let s = 0; s < RADIAL; s++) {
      const a = i * (RADIAL + 1) + s;
      const b = a + RADIAL + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // Close the crown: a low dome over the last ring.
  const topRing = rings * (RADIAL + 1);
  let cx = 0;
  let cz = 0;
  for (let s = 0; s < RADIAL; s++) (cx += positions[(topRing + s) * 3]), (cz += positions[(topRing + s) * 3 + 2]);
  const centre = positions.length / 3;
  positions.push(cx / RADIAL, top + 0.15, cz / RADIAL);
  uvs.push(0, top);
  c.copy(light).lerp(new THREE.Color('#6c6d4c'), 0.4);
  colors.push(c.r, c.g, c.b);
  for (let s = 0; s < RADIAL; s++) index.push(centre, topRing + s + 1, topRing + s);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function Pinnacles() {
  const towers = useMemo(() => TOWERS.map(([x, z, r, above], i) => ({ g: towerGeometry(101 + i * 17, r, above), at: [x, 0, z] as [number, number, number] })), []);
  const material = useMemo(() => {
    const m = scannedMaterial('rock_face', { uvTile: 1, useColorMap: false, normalScale: 1.6 }, { roughness: 0.95 });
    m.vertexColors = true;
    return meltIntoCloud(m);
  }, []);
  useEffect(() => () => (material.dispose(), towers.forEach((s) => s.g.dispose())), [material, towers]);
  return (
    <group userData={{ bake: 'skip' }}>
      {towers.map((s, i) => (
        <mesh key={i} geometry={s.g} material={material} position={s.at} />
      ))}
    </group>
  );
}
