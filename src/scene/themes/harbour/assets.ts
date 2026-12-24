import * as THREE from 'three';
import { fresh } from '../../../lib/fresh';
import { loadGltf } from '../../../lib/loadGltf';

/** The harbour built in Blender (scripts/blender/harbour.py): one glTF, its lightmap, the sheet of roses. */
export interface HarbourAssets {
  /** By node name, less the ':' the loader drops: 'bakedplanks', 'liveroses', 'plantwillow-0' … */
  meshes: Map<string, THREE.Mesh>;
  lightMap: THREE.Texture;
  range: number;
  roses: THREE.Texture;
  willow: THREE.Texture;
  pad: THREE.Texture;
}

const BASE = 'models/harbour/';
let loading: Promise<HarbourAssets> | null = null;

export function loadHarbour(): Promise<HarbourAssets> {
  if (loading) return loading;
  const tex = new THREE.TextureLoader();
  const colour = (url: string) =>
    tex.loadAsync(url).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false;
      t.anisotropy = 8;
      return t;
    });
  loading = Promise.all([
    loadGltf(`${BASE}harbour.gltf.json`),
    colour(`${BASE}lightmap.png`),
    fetch(fresh(`${BASE}meta.json`)).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status} harbour meta.json`);
      return r.json() as Promise<{ range: number }>;
    }),
    colour(`${BASE}roses.png`),
    colour('models/garden/willow.png'),
    colour('models/garden/lilypad.png'),
  ]).then(([gltf, lightMap, meta, roses, willow, pad]) => {
    lightMap.channel = 1;
    willow.wrapS = willow.wrapT = THREE.RepeatWrapping;
    const meshes = new Map<string, THREE.Mesh>();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => (o as THREE.Mesh).isMesh && meshes.set(o.name.replace(':', ''), o as THREE.Mesh));
    return { meshes, lightMap, range: meta.range, roses, willow, pad };
  });
  return loading;
}
