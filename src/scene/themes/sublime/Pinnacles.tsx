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
  // North, before the summit: kept below the summit's eye, as in the painting.
  [-13, -46, 1.6, 10],
  [-6.5, -52, 1.1, 7.5],
  [8.5, -47, 1.8, 11.5],
  [15, -55, 1.4, 7],
  [-21, -56, 1.3, 6],
  [2.5, -60, 1.9, 8.5],
  [-9, -64, 1.6, 5],
  // West, against the sun.
  [-17, -3.5, 1.3, 15],
  [-22, -21.5, 1.7, 17],
  [-14, -26, 1.0, 11],
  [-25, -9, 1.4, 12],
  // East, low in the storm.
  [17, -12, 1.5, 8],
  [21, -29, 1.8, 9],
  // Close by the ridge.
  [-10.5, -29, 1.15, 14],
  [9, -6, 1.0, 12],
  [11.5, -35, 1.3, 12.5],
  // South, seen looking back from the summit.
  [-10, 7, 1.4, 12],
  [11, 4, 1.6, 13],
];

/** Crown of each tower, local: [x, y, z, radius], for the pines. */
/** Leaning towers move their crowns: the pines find them through towerCrown(). */
export const TOWER_CROWNS: (readonly [number, number, number, number])[] = [];

const RADIAL = 44;
const RING = 0.22;

function towerGeometry(seed: number, r0: number, above: number) {
  const random = rng(seed);
  const bottom = SEA_LEVEL - 8;
  const top = SEA_LEVEL + above;
  const height = top - bottom;
  // Beds from the top down, 2 … 4.5 m thick, each shifted a little off the one below.
  const beds: { y0: number; y1: number; dx: number; dz: number; k: number }[] = [];
  for (let y = top; y > bottom; ) {
    const th = 2 + random() * 2.5;
    beds.push({ y0: y - th, y1: y, dx: (random() - 0.5) * r0 * 0.16, dz: (random() - 0.5) * r0 * 0.16, k: 0.9 + random() * 0.16 });
    y -= th;
  }
  // Vertical fissures: several narrow clefts, one of them often deep enough to all but split the tower.
  const joints = Array.from({ length: 3 + Math.floor(random() * 3) }, (_, i) => ({ a: random() * Math.PI * 2, w: 0.03 + random() * 0.05, deep: i === 0 ? 0.45 + random() * 0.2 : 0.18 + random() * 0.22 }));
  // The whole tower leans a little, more toward the top.
  const lean = { x: (random() - 0.5) * r0 * 1.4, z: (random() - 0.5) * r0 * 1.4 };
  // A broken crown: higher on one side, notched.
  const jag = (a: number) => 1.1 * fbm2(Math.cos(a) * 1.4 + seed * 0.3, Math.sin(a) * 1.4, 3);
  const ellipse = 0.7 + random() * 0.45;
  const turn = random() * Math.PI;
  const rings = Math.ceil(height / RING);
  TOWER_CROWNS.push([lean.x, top - 0.9, lean.z, r0 * 0.3]);
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const light = new THREE.Color('#7a7166');
  const dark = new THREE.Color('#3e3833');
  const seam = new THREE.Color('#2f2b27');
  const c = new THREE.Color();
  const radiusAt = (a: number, y: number) => {
    const t = (y - bottom) / height;
    const bed = beds.find((b) => y >= b.y0 - 1e-6) ?? beds[beds.length - 1];
    const f = (y - bed.y0) / (bed.y1 - bed.y0);
    // Each bed stands sheer, undercut at its foot, deeper on some sides than others (in places not at all); the crown rounds off.
    const notch = THREE.MathUtils.smoothstep(noise2(Math.cos(a) * 1.3 + bed.y0 * 2.7, Math.sin(a) * 1.3 + seed), 0.45, 0.8);
    const profile = 1 - 0.07 * notch * (1 - THREE.MathUtils.smoothstep(f, 0.0, 0.1));
    let r = r0 * bed.k * profile * (1.25 - 0.55 * t) * (0.8 + 0.4 * fbm2(Math.cos(a) * 1.6 + seed, Math.sin(a) * 1.6 + y * 0.12, 3));
    for (const j of joints) {
      const da = Math.atan2(Math.sin(a - j.a), Math.cos(a - j.a));
      r *= 1 - j.deep * Math.exp(-((da / j.w) ** 2));
    }
    // Toward the crown the rock gives out unevenly: points and notches against the sky.
    const crown = 1 - THREE.MathUtils.smoothstep(top - y, jag(a) - 0.05, jag(a) + 0.5);
    return { r: r * (1 - 0.8 * crown), bed, f };
  };
  for (let i = 0; i <= rings; i++) {
    const y = Math.min(top, bottom + i * RING);
    for (let s = 0; s <= RADIAL; s++) {
      const a = (s / RADIAL) * Math.PI * 2;
      const { r, bed, f } = radiusAt(a, y);
      const ex = Math.cos(a) * r;
      const ez = Math.sin(a) * r * ellipse;
      const tt = ((y - bottom) / height) ** 2;
      const x = ex * Math.cos(turn) - ez * Math.sin(turn) + bed.dx + lean.x * tt;
      const z = ex * Math.sin(turn) + ez * Math.cos(turn) + bed.dz + lean.z * tt;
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
  // Close the crown: a low dome over a copy of the last ring, mapped flat from above.
  const topRing = rings * (RADIAL + 1);
  const capRing = positions.length / 3;
  const moss = new THREE.Color('#6c6d4c');
  let cx = 0;
  let cz = 0;
  for (let s = 0; s <= RADIAL; s++) {
    const px = positions[(topRing + s) * 3];
    const py = positions[(topRing + s) * 3 + 1];
    const pz = positions[(topRing + s) * 3 + 2];
    if (s < RADIAL) (cx += px), (cz += pz);
    positions.push(px, py, pz);
    uvs.push(px, pz);
    c.copy(light).lerp(moss, 0.25);
    colors.push(c.r, c.g, c.b);
  }
  const centre = positions.length / 3;
  positions.push(cx / RADIAL, top + 0.15, cz / RADIAL);
  uvs.push(cx / RADIAL, cz / RADIAL);
  c.copy(light).lerp(moss, 0.45);
  colors.push(c.r, c.g, c.b);
  for (let s = 0; s < RADIAL; s++) index.push(centre, capRing + s + 1, capRing + s);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Built once, at load: their crowns (TOWER_CROWNS, local to each tower) are read by the pines. */
const TOWER_GEOMETRIES = TOWERS.map(([, , r, above], i) => towerGeometry(101 + i * 17, r, above));
TOWER_CROWNS.forEach((c, i) => (TOWER_CROWNS[i] = [c[0] + TOWERS[i][0], c[1], c[2] + TOWERS[i][1], c[3]]));

export function Pinnacles() {
  const towers = useMemo(() => TOWERS.map(([x, z], i) => ({ g: TOWER_GEOMETRIES[i], at: [x, 0, z] as [number, number, number] })), []);
  const material = useMemo(() => {
    const m = scannedMaterial('rock_face', { uvTile: 1, useColorMap: false, normalScale: 1.6 }, { roughness: 0.95 });
    m.vertexColors = true;
    return meltIntoCloud(m);
  }, []);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <group userData={{ bake: 'skip' }}>
      {towers.map((s, i) => (
        <mesh key={i} geometry={s.g} material={material} position={s.at} />
      ))}
    </group>
  );
}
