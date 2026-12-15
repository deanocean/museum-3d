import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { climbAt } from '../../../content/rooms/sublime';
import type { Vec2 } from '../../../content/types';
import { cragHeightAt, warpedDistance } from './Crag';
import { meltIntoCloud } from './lowFog';
import { TOWER_CROWNS } from './Pinnacles';
import { rng } from './terrain';

/** Colours each part of a tree by a vertex colour, so one material serves the whole tree. */
function painted(g: THREE.BufferGeometry, color: THREE.Color, jitter: () => number) {
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const k = 0.85 + jitter() * 0.3;
  for (let i = 0; i < n; i++) col.set([color.r * k, color.g * k, color.b * k], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

/**
 * A mountain pine, 1 m tall: a thin, crooked trunk with whorls of short
 * limbs, each ending in a flat tuft of needles; gaps between the whorls,
 * longer limbs on the lee side, a ragged crown. Seen against fog they read
 * as the dark, combed silhouettes of Friedrich's pines.
 */
function pineGeometry(seed: number) {
  const random = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const bark = new THREE.Color('#3a2f27');
  const needles = new THREE.Color('#222c25');
  const lean = (random() - 0.5) * 0.1;
  const bend = (t: number) => lean * t * t + Math.sin(t * 7 + seed) * 0.012;
  const trunk = new THREE.CylinderGeometry(0.006, 0.022, 1, 5, 6);
  const tp = trunk.attributes.position as THREE.BufferAttribute;
  for (let v = 0; v < tp.count; v++) tp.setX(v, tp.getX(v) + bend(tp.getY(v) + 0.5));
  trunk.translate(0, 0.5, 0);
  parts.push(painted(trunk, bark, random));
  const whorls = 9 + Math.floor(random() * 5);
  for (let i = 0; i < whorls; i++) {
    const t = 0.3 + (i / whorls) * 0.68 + (random() - 0.5) * 0.04;
    if (random() < 0.12 && i < whorls - 2) continue; // a gap where a whorl broke off
    const reach = (0.05 + 0.24 * (1 - t) ** 1.2) * (0.7 + random() * 0.6);
    const limbs = 2 + Math.floor(random() * 3);
    for (let l = 0; l < limbs; l++) {
      // Longer to leeward (+x).
      const a = random() * Math.PI * 2;
      const r = reach * (0.75 + 0.45 * Math.cos(a) + random() * 0.3);
      if (r < 0.03) continue;
      const tuft = new THREE.IcosahedronGeometry(1, 0);
      const pp = tuft.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < pp.count; v++) pp.setXYZ(v, pp.getX(v) * (0.8 + random() * 0.4), pp.getY(v) * (0.8 + random() * 0.4), pp.getZ(v) * (0.8 + random() * 0.4));
      // A flat, elongated pad along the limb, drooping a little at its tip.
      tuft.scale(r * 0.55, 0.022 + r * 0.12, 0.03 + r * 0.28);
      tuft.rotateZ(-0.12 - random() * 0.15);
      tuft.translate(r * 0.55, -r * 0.08, 0);
      tuft.rotateY(a);
      tuft.translate(bend(t), t, 0);
      parts.push(painted(tuft, needles, random));
      const limb = new THREE.CylinderGeometry(0.002, 0.005, r * 0.8, 3);
      limb.rotateZ(Math.PI / 2 + 0.15);
      limb.translate(r * 0.4, 0, 0);
      limb.rotateY(a);
      limb.translate(bend(t), t, 0);
      parts.push(painted(limb, bark, random));
    }
  }
  // The leader: a small tuft on top.
  const top = new THREE.IcosahedronGeometry(1, 0);
  top.scale(0.03, 0.08, 0.03);
  top.translate(bend(1), 0.97, 0);
  parts.push(painted(top, needles, random));
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()))!;
  parts.forEach((p) => p.dispose());
  g.computeVertexNormals();
  return g;
}

/** A dead pine, 1 m tall: a silvered trunk and a few stiff broken limbs, as on Friedrich's crags. */
function snagGeometry(seed: number) {
  const random = rng(seed);
  const wood = new THREE.Color('#8c877d');
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.012, 0.035, 1, 6, 4);
  trunk.translate(0, 0.5, 0);
  parts.push(painted(trunk, wood, random));
  const limbs = 5 + Math.floor(random() * 4);
  for (let i = 0; i < limbs; i++) {
    const y = 0.3 + random() * 0.6;
    const len = (0.12 + random() * 0.25) * (1.1 - y);
    const limb = new THREE.CylinderGeometry(0.004, 0.012, len, 4);
    limb.translate(0, len / 2, 0);
    limb.rotateZ(-(0.9 + random() * 0.8));
    limb.rotateY(random() * Math.PI * 2);
    limb.translate(0, y, 0);
    parts.push(painted(limb, wood, random));
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()))!;
  parts.forEach((p) => p.dispose());
  g.computeVertexNormals();
  return g;
}

interface Planted {
  at: THREE.Vector3;
  height: number;
  turn: number;
}

/**
 * Pines on the crowns of the towers and on the ledges just below the ridge,
 * and a few dead ones on the ridge itself. `keepClear`: plan points (the
 * paintings) where nothing may stand in front of or behind the work.
 */
export function Trees({ outline, keepClear }: { outline: readonly Vec2[]; keepClear: readonly Vec2[] }) {
  const { pines, snags } = useMemo(() => {
    const random = rng(1818);
    const pines: Planted[] = [];
    for (const [x, y, z, r] of TOWER_CROWNS) {
      const n = 1 + Math.floor(random() * 4);
      for (let i = 0; i < n; i++) {
        const a = random() * Math.PI * 2;
        const d = Math.sqrt(random()) * r;
        pines.push({ at: new THREE.Vector3(x + Math.cos(a) * d, y - 0.1, z + Math.sin(a) * d), height: r * (1.2 + random() * 1.6), turn: random() * Math.PI * 2 });
      }
    }
    // Ledges under the ridge: rooted on the rock a metre or more out and below the walk.
    let tries = 0;
    let onLedges = 0;
    while (onLedges < 22 && tries++ < 6000) {
      const x = -14 + random() * 30;
      const z = -44 + random() * 46;
      const d = warpedDistance(x, z, outline);
      if (d < 2 || d > 6) continue;
      if (z > -3 && Math.abs(x) < 5) continue; // the doorway's view out
      if (keepClear.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 5)) continue;
      const y = cragHeightAt(x, z, d);
      const below = climbAt(z) - y;
      if (below < 2.2 || below > 8) continue;
      if (pines.some((p) => Math.hypot(p.at.x - x, p.at.z - z) < 1.3)) continue;
      pines.push({ at: new THREE.Vector3(x, y - 0.05, z), height: 1.4 + random() * 2.2, turn: random() * Math.PI * 2 });
      onLedges++;
    }
    // Dead pines on the brink: one by the arrival ledge, one on the west outcrop, one below the summit.
    const snags: Planted[] = (
      [
        [-3.3, -2.6, 2.8],
        [-4.2, -15.0, 3.4],
        [3.7, -33.5, 3.1],
      ] as const
    ).map(([x, z, h]) => ({ at: new THREE.Vector3(x, cragHeightAt(x, z, warpedDistance(x, z, outline)) - 0.05, z), height: h, turn: random() * Math.PI * 2 }));
    return { pines, snags };
  }, [outline, keepClear]);

  const meshes = useMemo(() => {
    const material = meltIntoCloud(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }));
    const variants = [pineGeometry(3), pineGeometry(11), pineGeometry(29)];
    const dummy = new THREE.Object3D();
    const place = (g: THREE.BufferGeometry, list: Planted[]) => {
      const mesh = new THREE.InstancedMesh(g, material, Math.max(1, list.length));
      mesh.count = list.length;
      list.forEach((p, i) => {
        dummy.position.copy(p.at);
        dummy.rotation.set(0, p.turn, 0);
        dummy.scale.setScalar(p.height);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.computeBoundingSphere();
      mesh.userData.bake = 'skip';
      return mesh;
    };
    const out = variants.map((g, v) => place(g, pines.filter((_, i) => i % variants.length === v)));
    out.push(place(snagGeometry(5), snags));
    return { out, material };
  }, [pines, snags]);
  useEffect(
    () => () => {
      meshes.material.dispose();
      meshes.out.forEach((m) => m.geometry.dispose());
    },
    [meshes],
  );
  return (
    <group userData={{ bake: 'skip' }}>
      {meshes.out.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </group>
  );
}
