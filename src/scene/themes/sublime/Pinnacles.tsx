import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Vec2 } from '../../../content/types';
import { SEA_LEVEL } from './CloudSea';
import { meltIntoCloud } from './lowFog';
import { fbm2, rng, signedDistance } from './terrain';

/**
 * Rock pinnacles standing up out of the cloud below the ridge, like the
 * sandstone towers in Friedrich's painting: near enough to give the drop a
 * scale, half lost in the cloud.
 */
export function Pinnacles({ outline }: { outline: readonly Vec2[] }) {
  const spires = useMemo(() => {
    const random = rng(23);
    const out: { g: THREE.BufferGeometry; at: [number, number, number] }[] = [];
    let tries = 0;
    while (out.length < 10 && tries++ < 3000) {
      const x = -26 + random() * 52;
      const z = -58 + random() * 62;
      const d = signedDistance([x, z], outline);
      if (d < 12 || d > 30) continue;
      if (out.some((o) => Math.hypot(o.at[0] - x, o.at[2] - z) < 9)) continue;
      // Keep the doorway's view out clear, and leave the storm side low.
      if (z > -2) continue;
      const r = 0.7 + random() * 1.1;
      const above = 1.2 + random() * 4.5 * (x > 4 ? 0.6 : 1);
      const h = above - SEA_LEVEL + 8;
      const g = new THREE.CylinderGeometry(r * 0.3, r * 1.4, h, 18, 20, false);
      const pos = g.attributes.position as THREE.BufferAttribute;
      const seed = random() * 40;
      for (let v = 0; v < pos.count; v++) {
        const px = pos.getX(v);
        const py = pos.getY(v);
        const pz = pos.getZ(v);
        const t = (py + h / 2) / h;
        const a = Math.atan2(pz, px);
        // Weathered in bands, and broken off unevenly at the top.
        const k = 0.55 + 0.9 * fbm2(Math.cos(a) * 2.2 + seed, t * h * 0.6 + Math.sin(a) * 2.2, 5);
        const top = t > 0.98 ? (fbm2(px * 2 + seed, pz * 2, 2) - 0.5) * r * 1.6 : 0;
        // Narrow, crooked spires: thinner toward the top, leaning a little.
        const lean = t * t * (fbm2(seed, 3.3, 2) - 0.5) * r * 1.5;
        pos.setXYZ(v, px * k + lean, py + top, pz * k);
      }
      g.computeVertexNormals();
      out.push({ g, at: [x, SEA_LEVEL - 8 + h / 2, z] });
    }
    return out;
  }, [outline]);
  const material = useMemo(() => meltIntoCloud(new THREE.MeshStandardMaterial({ color: '#5d5952', roughness: 0.95 }), 4), []);
  useEffect(() => () => (material.dispose(), spires.forEach((s) => s.g.dispose())), [material, spires]);
  return (
    <group userData={{ bake: 'skip' }}>
      {spires.map((s, i) => (
        <mesh key={i} geometry={s.g} material={material} position={s.at} />
      ))}
    </group>
  );
}
