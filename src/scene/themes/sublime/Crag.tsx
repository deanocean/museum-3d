import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { climbAt } from '../../../content/rooms/sublime';
import type { Vec2 } from '../../../content/types';
import { scannedMaterial } from '../../../lib/scannedMaterial';
import { meltIntoCloud } from './lowFog';
import { fbm2, noise2, signedDistance } from './terrain';

/** Grid spacing of the rock, metres. */
const STEP = 0.22;
/** How far round the walkable outline the rock (and its cliffs) is built. */
const MARGIN = 9;
/** How far below the walk the cliffs go (well under the cloud). */
const DEPTH = 18;
/** Thickness of one bed of the sandstone, metres: the cliffs break into ledges at this pitch. */
const BED = 1.15;

/** Width of rough rock left beyond the walkable edge before the drop, metres. */
function lipAt(x: number, z: number) {
  return 0.3 + 0.6 * fbm2(x * 0.32 + 3.1, z * 0.32 - 1.7, 3);
}

/** The walk's own relief: low steps where the beds crop out on the climbs, and a faint unevenness everywhere. */
function walkRelief(x: number, z: number) {
  const bumps = (fbm2(x * 0.9, z * 0.9, 3) - 0.5) * 0.07;
  const y = climbAt(z);
  // Ramps: the beds stand out as shallow risers, offset so the average still matches the feet.
  const slope = Math.abs(climbAt(z - 0.25) - climbAt(z + 0.25)) * 2;
  if (slope < 0.05) return bumps;
  const pitch = 0.26;
  const q = y / pitch + (fbm2(x * 0.7, z * 0.3, 2) - 0.5) * 0.8;
  const frac = q - Math.floor(q);
  return bumps + (THREE.MathUtils.smoothstep(frac, 0.0, 0.25) - frac) * pitch * 0.8;
}

/**
 * Signed distance to the walkable outline, the cliffs beyond it pushed in
 * and out by up to a metre so the drop never follows the outline's straight
 * edges; on the walk itself, the true distance.
 */
export function warpedDistance(x: number, z: number, outline: readonly Vec2[]) {
  const d = signedDistance([x, z], outline);
  return d <= 0 ? d : d + (fbm2(x * 0.22 + 31, z * 0.22 - 9, 3) - 0.5) * 2.2 * THREE.MathUtils.smoothstep(d, 0.2, 1.4);
}

/** Height of the rock at a plan point, from its signed distance to the walkable outline. */
function heightAt(x: number, z: number, d: number) {
  const base = climbAt(z);
  const lip = lipAt(x, z);
  if (d <= lip) {
    // The walk follows the climb; toward the brink the rock rounds over, here and
    // there rising into a rim of broken rock.
    const roll = THREE.MathUtils.smoothstep(d, lip - 0.35, lip);
    const out = d > 0 ? Math.min(1, d / lip) : 0;
    const rim =
      THREE.MathUtils.smoothstep(fbm2(x * 0.55 + 20, z * 0.55, 3), 0.48, 0.72) * Math.sin(Math.PI * out) * 0.8 +
      // Serrations: short teeth of rock along the brink.
      THREE.MathUtils.smoothstep(noise2(x * 1.4 + 7, z * 1.4), 0.6, 0.95) * Math.sin(Math.PI * out) * 0.18;
    return base + walkRelief(x, z) - roll * 0.4 + rim + (fbm2(x * 1.7, z * 1.7, 2) - 0.5) * 0.25 * out;
  }
  const t = d - lip;
  const rough = fbm2(x * 0.45 - 5, z * 0.45 + 2, 4);
  // A sheer drop, down under the cloud.
  let y = -0.4 - (t * 5.5 + t * t * 1.6) * (0.75 + 0.5 * rough);
  // Lower down, the cliffs break along the beds: narrow ledges and steep risers.
  const q = y / BED + (fbm2(x * 0.2, z * 0.2, 2) - 0.5) * 0.9;
  const frac = q - Math.floor(q);
  y += (THREE.MathUtils.smoothstep(frac, 0.0, 0.25) - frac) * BED * 0.7 * THREE.MathUtils.smoothstep(-y, 1.8, 4);
  y += (noise2(x * 2.1, z * 2.1) - 0.5) * 0.35;
  return base + Math.max(-DEPTH, y);
}

const COLORS = {
  top: new THREE.Color('#57514a'),
  pale: new THREE.Color('#7a736a'),
  lichen: new THREE.Color('#5f6247'),
  cliff: new THREE.Color('#4a433c'),
  bed: new THREE.Color('#2f2a26'),
  dark: new THREE.Color('#221f1c'),
};

/**
 * The ridge: one sheet of rock over the walkable outline and a little past
 * it, its brink broken and serrated, falling away in bedded cliffs into the
 * cloud.
 */
export function Crag({ outline }: { outline: readonly Vec2[] }) {
  const geometry = useMemo(() => {
    const xs = outline.map(([x]) => x);
    const zs = outline.map(([, z]) => z);
    const x0 = Math.min(...xs) - MARGIN;
    const x1 = Math.max(...xs) + MARGIN;
    const z0 = Math.min(...zs) - MARGIN;
    const z1 = Math.max(...zs) + 1;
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
        const d = warpedDistance(x, z, outline);
        ds[k] = d;
        const y = heightAt(x, z, d);
        const below = climbAt(z) - y;
        // Break the grid on the cliffs: push the faces in and out, a little differently in every bed.
        if (below > 0.8) {
          const bed = Math.floor(y / BED);
          const n = fbm2(x * 0.5 + 40 + bed * 3.7, z * 0.5, 3) - 0.5;
          x += n * 1.1;
          z += (fbm2(x * 0.5, z * 0.5 + 40 + bed * 5.1, 3) - 0.5) * 1.1;
        }
        positions.set([x, y, z], k * 3);
        // Metres; down the cliffs the height is folded in so the rock does not smear.
        uvs.set([x + y * 0.6, z - y * 0.6], k * 2);
        const steep = THREE.MathUtils.clamp(below / 2.5, 0, 1);
        const n = fbm2(x * 0.5, z * 0.5, 3);
        c.copy(COLORS.top).lerp(COLORS.pale, THREE.MathUtils.smoothstep(n, 0.5, 0.75));
        c.lerp(COLORS.lichen, THREE.MathUtils.smoothstep(fbm2(x * 1.3 + 9, z * 1.3, 3), 0.6, 0.74) * (1 - steep) * 0.75);
        c.lerp(COLORS.cliff, steep);
        // Beds: each a slightly different tone, with a dark seam at its foot.
        if (steep > 0.3) {
          const q = y / BED + (fbm2(x * 0.2, z * 0.2, 2) - 0.5) * 0.9;
          const frac = q - Math.floor(q);
          const tone = 0.82 + 0.3 * noise2(Math.floor(q) * 7.3, 0.5);
          c.multiplyScalar(tone);
          c.lerp(COLORS.bed, (1 - THREE.MathUtils.smoothstep(frac, 0.0, 0.12)) * 0.6 * steep);
          // Streaks run down the faces where water has stained them.
          const streak = THREE.MathUtils.smoothstep(noise2(x * 3.1 + z * 0.4, y * 0.15), 0.62, 0.9);
          c.lerp(COLORS.dark, streak * 0.35 * steep);
        }
        c.lerp(COLORS.dark, THREE.MathUtils.smoothstep(below, 6, 15) * 0.7);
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

  // The scan gives the rock its grain and cracks; the colour stays our own (vertex colours).
  const material = useMemo(() => {
    const m = scannedMaterial('rock_face', { uvTile: 1, useColorMap: false, normalScale: 1.5 }, { roughness: 0.95 });
    m.vertexColors = true;
    return meltIntoCloud(m);
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return (
    <group userData={{ bake: 'skip' }}>
      <mesh geometry={geometry} material={material} receiveShadow />
    </group>
  );
}

export { heightAt as cragHeightAt };
