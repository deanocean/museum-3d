import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { loadGltf } from '../../../lib/loadGltf';
import { simplified, simplifierReady } from '../garden/scatter';

/**
 * Scanned rock from Poly Haven (CC0; src/content/assets.json), ready to
 * place many times: the model's one mesh, centred on its footprint with its
 * base at y = 0, optionally stood upright and thinned. The summit is built
 * from these so the rock has real grain and fracture, not noise.
 */
export interface Rock {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  /** Size of the placed geometry, metres. */
  size: THREE.Vector3;
  /** Middle of the highest part of the rock (x, z) and its height, geometry space: where something may stand on it. */
  crown: THREE.Vector3;
}

export interface RockOptions {
  /** Turn the model's long x axis upright (a cliff face becomes a tower). */
  upright?: boolean;
  /** Keep about this share of the triangles. */
  keep?: number;
}

const cache = new Map<string, Promise<Rock>>();

async function prepare(id: string, { upright = false, keep = 1 }: RockOptions): Promise<Rock> {
  const gltf = await loadGltf(`models/${id}.gltf.json`);
  let mesh: THREE.Mesh | null = null;
  gltf.scene.traverse((o) => {
    if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
  });
  if (!mesh) throw new Error(`no mesh in ${id}`);
  const found = mesh as THREE.Mesh;
  found.updateWorldMatrix(true, false);
  let geometry = found.geometry.clone().applyMatrix4(found.matrixWorld);
  if (upright) geometry.rotateZ(Math.PI / 2);
  if (keep < 1) {
    await simplifierReady;
    geometry = simplified(geometry, keep, 0.01);
  }
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const centre = box.getCenter(new THREE.Vector3());
  geometry.translate(-centre.x, -box.min.y, -centre.z);
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  // The crown: the centroid of everything in the top 6% of the height.
  const pos = geometry.getAttribute('position');
  const crown = new THREE.Vector3();
  let n = 0;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < size.y * 0.94) continue;
    crown.x += pos.getX(i);
    crown.z += pos.getZ(i);
    n++;
  }
  crown.set(crown.x / Math.max(1, n), size.y, crown.z / Math.max(1, n));
  const material = (found.material as THREE.MeshStandardMaterial).clone();
  return { geometry, material, size, crown };
}

/** The prepared rock once it has loaded (null until then). */
export function useRock(id: string, options: RockOptions = {}): Rock | null {
  const key = `${id}|${options.upright ? 1 : 0}|${options.keep ?? 1}`;
  const [rock, setRock] = useState<Rock | null>(null);
  useEffect(() => {
    let alive = true;
    let p = cache.get(key);
    if (!p) {
      p = prepare(id, options);
      cache.set(key, p);
    }
    p.then(
      (r) => alive && setRock(r),
      (e) => console.warn(`[sublime] rock ${id}:`, e),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return rock;
}
