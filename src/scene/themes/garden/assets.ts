import { fresh } from '../../../lib/fresh';
import * as THREE from 'three';
import { loadGltf } from '../../../lib/loadGltf';
import { useMuseum } from '../../../state/store';
import { frames } from '../../../lib/loads';
import { imageEntry } from '../../paintingTexture';
import { garden } from '../../../content/rooms/garden';
import { simplified, simplifierReady, type ScatterLevel } from './scatter';

/**
 * The garden built in Blender (scripts/blender/garden.py): one glTF with the
 * baked boards, bridge and banks, the willows and the pieces the page
 * scatters (lily pads, a water lily, reeds), the lightmap atlas, and
 * meta.json saying where everything grows. Loaded once, shared.
 */
export type Spot = readonly number[];

export interface GardenMeta {
  lilies: Spot[]; // x, z, scale, yaw, variant
  flowers: Spot[]; // x, z, scale, yaw
  reeds: Spot[]; // x, z, scale, yaw
  farWillows: Spot[]; // x, z, scale, yaw
  plants: Record<string, Spot[]>; // x, y, z, yaw, scale
  lightmap: { range: number };
  sun: { dir: [number, number, number]; strength: number; color: [number, number, number]; sky: number };
}

export interface GardenAssets {
  scene: THREE.Group;
  lightMap: THREE.Texture;
  willowLeaves: THREE.Texture;
  rosesMap: THREE.Texture;
  padMap: THREE.Texture;
  wisteriaMap: THREE.Texture;
  meta: GardenMeta;
}

const BASE = 'models/garden/';
let loading: Promise<GardenAssets> | null = null;

export function loadGarden(): Promise<GardenAssets> {
  if (loading) return loading;
  const tex = new THREE.TextureLoader();
  // Each file is named, so a failure (or a file still not here after a while) says which one, on screen too.
  const pending = new Set<string>();
  const track = <T,>(name: string, p: Promise<T>) => {
    pending.add(name);
    return p.then(
      (v) => {
        pending.delete(name);
        return v;
      },
      (e: unknown) => {
        const why = e instanceof Error ? e.message : String(e);
        useMuseum.setState({ loadNotice: `光之花園載入失敗：${name}（${why.slice(0, 120)}）` });
        throw new Error(`${name}: ${why}`);
      },
    );
  };
  const slow = setTimeout(() => {
    if (pending.size && !useMuseum.getState().loadNotice) useMuseum.setState({ loadNotice: `光之花園還在載入：${[...pending].join('、')}` });
  }, 45000);
  loading = Promise.all([
    track('garden.gltf.json', loadGltf(`${BASE}garden.gltf.json`)),
    track('lightmap.png', tex.loadAsync(`${BASE}lightmap.png`)),
    track('willow.png', tex.loadAsync(`${BASE}willow.png`)),
    track('roses.png', tex.loadAsync(`${BASE}roses.png`)),
    track('lilypad.png', tex.loadAsync(`${BASE}lilypad.png`)),
    track('wisteria.png', tex.loadAsync(`${BASE}wisteria.png`)),
    track(
      'meta.json',
      fetch(fresh(`${BASE}meta.json`)).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<GardenMeta>;
      }),
    ),
    simplifierReady,
  ]).then(([gltf, lightMap, willowLeaves, rosesMap, padMap, wisteriaMap, meta]) => {
    clearTimeout(slow);
    if (useMuseum.getState().loadNotice?.startsWith('光之花園還在載入')) useMuseum.setState({ loadNotice: null });
    padMap.colorSpace = THREE.SRGBColorSpace;
    padMap.flipY = false;
    padMap.anisotropy = 8;
    rosesMap.colorSpace = THREE.SRGBColorSpace;
    rosesMap.flipY = false;
    wisteriaMap.colorSpace = THREE.SRGBColorSpace;
    wisteriaMap.flipY = false;
    wisteriaMap.anisotropy = 4;
    lightMap.flipY = false;
    lightMap.channel = 1;
    lightMap.colorSpace = THREE.SRGBColorSpace;
    lightMap.generateMipmaps = true;
    lightMap.minFilter = THREE.LinearMipmapLinearFilter;
    lightMap.anisotropy = 4;
    willowLeaves.colorSpace = THREE.SRGBColorSpace;
    willowLeaves.wrapS = willowLeaves.wrapT = THREE.RepeatWrapping;
    willowLeaves.flipY = false;
    willowLeaves.anisotropy = 4;
    return { scene: gltf.scene, lightMap, willowLeaves, rosesMap, padMap, wisteriaMap, meta };
  });
  return loading;
}

/** One plant of a Poly Haven model: its meshes, each geometry moved so the plant stands at the origin, and lighter copies of it for further off. */
export type ModelVariant = { geometry: THREE.BufferGeometry; levels: ScatterLevel[]; material: THREE.Material }[];

/**
 * A Poly Haven model (scripts/fetch-assets.mjs) as its variants. The plant
 * files hold several plants side by side (shrub_03_a … _d); each is one
 * variant, sorted by name, the same order scripts/blender/garden.py uses for
 * the bake's shadows. A spot shows one of them, never the whole row.
 */
const models = new Map<string, Promise<ModelVariant[]>>();
export function loadModelParts(id: string) {
  let p = models.get(id);
  if (!p) {
    p = Promise.all([loadGltf(`models/${id}.gltf.json`), simplifierReady]).then(async ([g]) => {
      g.scene.updateMatrixWorld(true);
      const tops = [...g.scene.children].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      const at = new THREE.Vector3();
      const variants = tops
        .map((top) => {
          top.getWorldPosition(at);
          const shift = new THREE.Matrix4().makeTranslation(-at.x, 0, -at.z);
          const parts: ModelVariant = [];
          top.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            parts.push({ geometry: m.geometry.clone().applyMatrix4(m.matrixWorld).applyMatrix4(shift), levels: [], material: m.material as THREE.Material });
          });
          return parts;
        })
        .filter((v) => v.length > 0);
      // Full leaves near; past 12 m about a third of the triangles, past 28 m about a tenth. A part to a frame: the visitor is walking about meanwhile.
      for (const part of variants.flat()) {
        await frames(1);
        part.levels = [
          { geometry: part.geometry, upTo: 12 },
          { geometry: simplified(part.geometry, 0.3), upTo: 28 },
          { geometry: simplified(part.geometry, 0.1, 0.05), upTo: Infinity },
        ];
      }
      return variants;
    });
    models.set(id, p);
  }
  return p;
}

/** A tiling Poly Haven texture set's colour map. */
const textures = new Map<string, THREE.Texture>();
export function tilingMap(id: string): THREE.Texture {
  let t = textures.get(id);
  if (!t) {
    t = new THREE.TextureLoader().load(`textures/${id}/diff.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    textures.set(id, t);
  }
  return t;
}

/** The plants that grow in the garden (meta.json also lists some that were taken out). */
export const plantsOf = (meta: GardenMeta) => Object.entries(meta.plants).filter(([, spots]) => spots.length > 0);

/** Everything the garden is built from. */
export const loadAllOfGarden = () => loadGarden().then((a) => Promise.all(plantsOf(a.meta).map(([id]) => loadModelParts(id))));

/** The same, ahead of time (ThemeEntry.prefetch), with its pictures fetched into the browser's cache. */
export async function prefetchGarden() {
  for (const id of ['oak_veneer_01', 'leafy_grass']) tilingMap(id);
  await loadAllOfGarden();
  await Promise.all(garden.paintings.map(({ paintingId }) => fetch(fresh(`${import.meta.env.BASE_URL}${imageEntry(paintingId)?.file}`)).then((r) => r.blob())));
}
