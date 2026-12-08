import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Vec2 } from '../../../content/types';
import { scannedMaterial } from '../../../lib/scannedMaterial';
import { meltIntoCloud } from './lowFog';
import { fbm2, noise2, rng, signedDistance } from './terrain';

/** Grid spacing of the rock, metres. */
const STEP = 0.25;
/** How far round the walkable outline the rock (and its cliffs) is built. */
const MARGIN = 9;
const DEEPEST = -16;

/** Width of rough rock left beyond the walkable edge before the drop, metres. */
function lipAt(x: number, z: number) {
  return 0.45 + 0.75 * fbm2(x * 0.32 + 3.1, z * 0.32 - 1.7, 3);
}

/** Height of the rock at a plan point, from its signed distance to the walkable outline. */
function heightAt(x: number, z: number, d: number) {
  const bumps = (fbm2(x * 0.9, z * 0.9, 3) - 0.5) * 0.06;
  const lip = lipAt(x, z);
  if (d <= lip) {
    // The walk stays level; toward the brink the rock rounds over.
    const roll = THREE.MathUtils.smoothstep(d, lip - 0.45, lip);
    return bumps - roll * 0.3 + (d > 0 ? (fbm2(x * 1.7, z * 1.7, 2) - 0.5) * 0.25 * Math.min(1, d / lip) : 0);
  }
  const t = d - lip;
  const rough = fbm2(x * 0.45 - 5, z * 0.45 + 2, 4);
  // A sheer drop, broken into ledges, down under the cloud.
  const ledges = Math.floor(t * 1.3 + rough * 2) * 0.35;
  const y = -0.3 - (t * 2.6 + t * t * 1.2) * (0.75 + 0.5 * rough) - ledges + (noise2(x * 2.1, z * 2.1) - 0.5) * 0.5;
  return Math.max(DEEPEST, y);
}

const COLORS = {
  top: new THREE.Color('#77716a'),
  pale: new THREE.Color('#9a958a'),
  lichen: new THREE.Color('#80825f'),
  cliff: new THREE.Color('#4b4741'),
  dark: new THREE.Color('#2f2c29'),
};

/**
 * The ridge: one sheet of rock over the walkable outline and a little past
 * it, falling away in cliffs into the cloud; a few boulders on the brink.
 * `keepClear` are plan points (the paintings) the boulders stay away from.
 */
export function Crag({ outline, keepClear }: { outline: readonly Vec2[]; keepClear: readonly Vec2[] }) {
  const geometry = useMemo(() => {
    const xs = outline.map(([x]) => x);
    const zs = outline.map(([, z]) => z);
    const x0 = Math.min(...xs) - MARGIN;
    const x1 = Math.max(...xs) + MARGIN;
    const z0 = Math.min(...zs) - MARGIN;
    const z1 = Math.max(...zs) + MARGIN;
    const nx = Math.ceil((x1 - x0) / STEP);
    const nz = Math.ceil((z1 - z0) / STEP);
    const positions = new Float32Array((nx + 1) * (nz + 1) * 3);
    const colors = new Float32Array(positions.length);
    const uvs = new Float32Array((nx + 1) * (nz + 1) * 2);
    const ds = new Float32Array((nx + 1) * (nz + 1));
    const c = new THREE.Color();
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const k = j * (nx + 1) + i;
        let x = x0 + i * STEP;
        let z = z0 + j * STEP;
        const d = signedDistance([x, z], outline);
        ds[k] = d;
        const y = heightAt(x, z, d);
        // Break the grid on the cliffs: push the faces in and out.
        if (y < -0.6) {
          const n = fbm2(x * 0.6 + 40, z * 0.6, 3) - 0.5;
          x += n * 0.9;
          z += (fbm2(x * 0.6, z * 0.6 + 40, 3) - 0.5) * 0.9;
        }
        positions.set([x, y, z], k * 3);
        // Metres; down the cliffs the height is folded in so the rock does not smear.
        uvs.set([x + y * 0.6, z - y * 0.6], k * 2);
        const steep = THREE.MathUtils.clamp(-y / 3, 0, 1);
        const n = fbm2(x * 0.5, z * 0.5, 3);
        c.copy(COLORS.top).lerp(COLORS.pale, THREE.MathUtils.smoothstep(n, 0.5, 0.75));
        c.lerp(COLORS.lichen, THREE.MathUtils.smoothstep(fbm2(x * 1.3 + 9, z * 1.3, 3), 0.62, 0.75) * (1 - steep) * 0.7);
        c.lerp(COLORS.cliff, steep);
        c.lerp(COLORS.dark, THREE.MathUtils.smoothstep(-y, 6, 14) * 0.8);
        // Cracks: dark seams in the rock.
        const seam = Math.abs(noise2(x * 0.8 + 3, z * 0.8) - 0.5);
        c.multiplyScalar(0.8 + 0.2 * THREE.MathUtils.smoothstep(seam, 0.0, 0.06));
        colors.set([c.r, c.g, c.b], k * 3);
      }
    }
    const index: number[] = [];
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        const b = a + 1;
        const cc = a + nx + 1;
        const dd = cc + 1;
        // Skip cells far out under the cloud.
        if (Math.min(ds[a], ds[b], ds[cc], ds[dd]) > MARGIN - 2) continue;
        index.push(a, cc, b, b, cc, dd);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }, [outline]);

  const boulders = useMemo(() => {
    const random = rng(7);
    const out: { pos: [number, number, number]; scale: [number, number, number]; rot: number; g: THREE.BufferGeometry }[] = [];
    let tries = 0;
    while (out.length < 26 && tries++ < 2000) {
      const i = Math.floor(random() * outline.length);
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      const t = random();
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[1] + (b[1] - a[1]) * t;
      // Out along the edge's outward normal, onto the lip.
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nx = -(b[1] - a[1]) / len;
      const nz = (b[0] - a[0]) / len;
      const out_ = 0.35 + random() * 0.6;
      let p: Vec2 = [x + nx * out_, z + nz * out_];
      if (signedDistance(p, outline) < 0) p = [x - nx * out_, z - nz * out_];
      if (signedDistance(p, outline) < 0.25) continue;
      if (keepClear.some(([cx, cz]) => Math.hypot(p[0] - cx, p[1] - cz) < 4.2)) continue;
      if (p[1] > -1.5 && Math.abs(p[0]) < 2.2) continue; // the doorway
      const s = 0.18 + random() ** 2 * 0.55;
      const geo = new THREE.IcosahedronGeometry(1, 3);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const seed = random() * 100;
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v);
        const vy = pos.getY(v);
        const vz = pos.getZ(v);
        const r = 0.75 + 0.5 * fbm2(vx * 1.3 + seed, vz * 1.3 + vy * 0.9, 3);
        // Flattened facets: rock splits along planes.
        pos.setXYZ(v, vx * r, Math.max(vy * r, -0.4), vz * r);
      }
      geo.computeVertexNormals();
      out.push({ pos: [p[0], -0.1, p[1]], scale: [s * (0.8 + random() * 0.5), s * (0.9 + random() * 0.8), s * (0.7 + random() * 0.4)], rot: random() * Math.PI * 2, g: geo });
    }
    return out;
  }, [outline, keepClear]);

  // The scan gives the rock its grain and cracks; the colour stays our own grey (vertex colours).
  const material = useMemo(() => {
    const m = scannedMaterial('rock_face', { uvTile: 1, useColorMap: false, normalScale: 1.4 }, { roughness: 0.95 });
    m.vertexColors = true;
    return meltIntoCloud(m, 3.5);
  }, []);
  const stone = useMemo(() => scannedMaterial('rock_boulder_dry', { uvTile: 1, color: '#9a958c', normalScale: 1.2 }, { color: '#6c675f', roughness: 0.92, flatShading: true }), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      stone.dispose();
      boulders.forEach((b) => b.g.dispose());
    },
    [geometry, material, stone, boulders],
  );
  return (
    <group userData={{ bake: 'skip' }}>
      <mesh geometry={geometry} material={material} />
      {boulders.map((b, i) => (
        <mesh key={i} geometry={b.g} material={stone} position={b.pos} scale={b.scale} rotation-y={b.rot} />
      ))}
    </group>
  );
}
