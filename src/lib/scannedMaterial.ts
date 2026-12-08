import * as THREE from 'three';
import assets from '../content/assets.json';
import manifest from '../content/generated/asset-manifest.json';

/**
 * Materials from scanned CC0 texture sets (Poly Haven, fetched by
 * scripts/fetch-assets.mjs): colour, OpenGL normal, roughness and ambient
 * occlusion maps.
 *
 * The material is returned at once with a plain colour, and its maps arrive
 * when loaded, so a room never waits on textures. If a set is not downloaded
 * yet, the plain material (or the given fallback maps) simply stays.
 */
export interface ScannedOptions {
  /** Metres one unit of the mesh's UVs covers (the `tile` the geometry was built with). */
  uvTile: number;
  /** Multiplies the colour map, or is the colour when `useColorMap` is false. */
  color?: THREE.ColorRepresentation;
  /**
   * False keeps only the surface (normal, roughness, occlusion) and takes the
   * colour from `color`: for tinting a set whose own colour does not suit.
   */
  useColorMap?: boolean;
  roughness?: number;
  metalness?: number;
  normalScale?: number;
  aoIntensity?: number;
  /** Map set to scale the scanned size by, e.g. 2 for tiles twice as large. */
  sizeScale?: number;
}

interface AssetEntry {
  id: string;
  sizeM: number;
}
const SIZES = new Map((assets.textures as AssetEntry[]).map((a) => [a.id, a.sizeM]));
const AVAILABLE = (manifest as { textures: Record<string, { maps: string[] }> }).textures;

const loader = new THREE.TextureLoader();
const cache = new Map<string, Promise<THREE.Texture>>();

function texture(id: string, map: string, repeat: number): Promise<THREE.Texture> {
  const key = `${id}/${map}@${repeat.toFixed(4)}`;
  let p = cache.get(key);
  if (!p) {
    p = loader.loadAsync(`textures/${id}/${map}.jpg`).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat, repeat);
      t.anisotropy = 8;
      t.colorSpace = map === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      return t;
    });
    cache.set(key, p);
  }
  return p;
}

export function hasScanned(id: string): boolean {
  return id in AVAILABLE;
}

export function scannedMaterial(id: string, opts: ScannedOptions, fallback?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color ?? '#ffffff',
    roughness: opts.roughness ?? 1,
    metalness: opts.metalness ?? 0,
    ...(hasScanned(id) ? {} : fallback),
  });
  mat.name = id;
  const entry = AVAILABLE[id];
  if (!entry) return mat;
  const repeat = opts.uvTile / ((SIZES.get(id) ?? 1) * (opts.sizeScale ?? 1));
  const want = entry.maps.filter((m) => m !== 'diff' || opts.useColorMap !== false);
  Promise.all(want.map((m) => texture(id, m, repeat).then((t) => [m, t] as const))).then(
    (maps) => {
      for (const [m, t] of maps) {
        if (m === 'diff') mat.map = t;
        if (m === 'nor_gl') {
          mat.normalMap = t;
          mat.normalScale.setScalar(opts.normalScale ?? 1);
        }
        if (m === 'rough') mat.roughnessMap = t;
        if (m === 'ao') {
          mat.aoMap = t;
          mat.aoMapIntensity = opts.aoIntensity ?? 1;
        }
      }
      mat.needsUpdate = true;
    },
    (e) => console.warn(`[textures] ${id}:`, e),
  );
  return mat;
}
