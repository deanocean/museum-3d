import * as THREE from 'three';
import { fresh } from '../../../lib/fresh';
import { loadGltf } from '../../../lib/loadGltf';
import { useMuseum } from '../../../state/store';

/**
 * The theatre built in Blender (scripts/blender/theater.py): one glTF whose
 * meshes are named <kind>:<material> (lm = lightmapped, vc = light in the
 * vertices), the lightmap atlas, the painted wing flats, and meta.json with
 * the bake's ranges and every candle flame. Loaded once, shared.
 */
export type Layer = 'house' | 'stage' | 'fill';

export interface TheaterMeta {
  layers: Layer[];
  range: Record<Layer, number>;
  /** x, y, z (room-local) and the flame's weight in its layer's bake (a chandelier's candles weigh most). */
  flames: { house: number[][]; stage: number[][] };
  chandeliers: [number, number, number][];
  /** The candles that are a painting's own light (by painting id), lit live, not baked. */
  paintingCandles?: Record<string, number[]>;
  /**
   * The double door at the top of the corridor: each leaf's mesh part, hinge and free edge as modelled
   * (standing `angle` degrees open), the point where the leaves meet when shut, and their height from
   * the sill (room-local; y of each point is the sill's).
   */
  door?: { leaves: { part: string; hinge: number[]; edge: number[]; angle: number }[]; shut: number[]; height: number };
}

export interface TheaterAssets {
  scene: THREE.Group;
  lightMap: THREE.Texture;
  scenery: THREE.Texture;
  meta: TheaterMeta;
}

const BASE = 'models/theater/';
let loading: Promise<TheaterAssets> | null = null;

export function loadTheater(): Promise<TheaterAssets> {
  if (loading) return loading;
  const tex = new THREE.TextureLoader();
  const named = <T,>(name: string, p: Promise<T>) =>
    p.catch((e: unknown) => {
      const why = e instanceof Error ? e.message : String(e);
      useMuseum.setState({ loadNotice: `光影劇場載入失敗：${name}（${why.slice(0, 120)}）` });
      throw new Error(`${name}: ${why}`);
    });
  loading = Promise.all([
    named('theater.gltf.json', loadGltf(`${BASE}theater.gltf.json`)),
    named('lightmap.png', tex.loadAsync(`${BASE}lightmap.png`)),
    named('scenery.jpg', tex.loadAsync(`${BASE}scenery.jpg`)),
    named(
      'meta.json',
      fetch(fresh(`${BASE}meta.json`)).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<TheaterMeta>;
      }),
    ),
  ]).then(([gltf, lightMap, scenery, meta]) => {
    lightMap.flipY = false;
    lightMap.channel = 1;
    lightMap.colorSpace = THREE.SRGBColorSpace;
    lightMap.generateMipmaps = true;
    lightMap.minFilter = THREE.LinearMipmapLinearFilter;
    lightMap.anisotropy = 4;
    scenery.flipY = false;
    scenery.colorSpace = THREE.SRGBColorSpace;
    scenery.anisotropy = 8;
    return { scene: gltf.scene, lightMap, scenery, meta };
  });
  return loading;
}
