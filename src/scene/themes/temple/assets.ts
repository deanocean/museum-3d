import * as THREE from 'three';
import { fresh } from '../../../lib/fresh';
import { loadGltf } from '../../../lib/loadGltf';
import { useMuseum } from '../../../state/store';

/**
 * The sanctuary built and lit in Blender (scripts/blender/temple.py): one glTF
 * whose meshes carry userData mode (lm = lightmapped, vc = light in the
 * vertices) and mat, the lightmap atlas, and meta.json with its range.
 */
export interface TempleAssets {
  scene: THREE.Group;
  lightMap: THREE.Texture;
  /** The bake's brightest stored value: light = texel × range. */
  range: number;
  /** Direction toward the baked sun, room-local. */
  sun: [number, number, number];
}

const BASE = 'models/temple/';
let loading: Promise<TempleAssets> | null = null;

export function loadTemple(): Promise<TempleAssets> {
  if (loading) return loading;
  const named = <T,>(name: string, p: Promise<T>) =>
    p.catch((e: unknown) => {
      const why = e instanceof Error ? e.message : String(e);
      useMuseum.setState({ loadNotice: `神話聖殿載入失敗：${name}（${why.slice(0, 120)}）` });
      throw new Error(`${name}: ${why}`);
    });
  loading = Promise.all([
    named('temple.gltf.json', loadGltf(`${BASE}temple.gltf.json`)),
    named('lightmap.jpg', new THREE.TextureLoader().loadAsync(`${BASE}lightmap.jpg`)),
    named(
      'meta.json',
      fetch(fresh(`${BASE}meta.json`)).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<{ range: number; sun: [number, number, number] }>;
      }),
    ),
  ]).then(([gltf, lightMap, meta]) => {
    lightMap.flipY = false;
    lightMap.channel = 1;
    lightMap.colorSpace = THREE.SRGBColorSpace;
    // (No mipmaps: the atlas's islands would bleed into each other.)
    lightMap.generateMipmaps = false;
    lightMap.minFilter = THREE.LinearFilter;
    return { scene: gltf.scene, lightMap, range: meta.range, sun: meta.sun };
  });
  loading.catch(() => (loading = null));
  return loading;
}
