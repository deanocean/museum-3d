import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import manifest from '../../content/generated/bake-manifest.json';
import { bakeKey, bakeRole } from './bakeKey';

/**
 * Lighting baked in Blender (scripts/blender/bake_room.py): for each bake
 * group, a glTF of its meshes carrying a second UV set laid out on one
 * lightmap atlas, and that atlas as a Radiance HDR image of the light that
 * reaches each surface indirectly and from the room's glowing surfaces.
 *
 * At runtime the page's own meshes are matched to the baked ones by bakeKey;
 * each match takes the baked geometry (same shape, plus the lightmap UVs) and
 * the atlas as its lightMap. Painting spotlights stay live, so the bake holds
 * only what they cannot do: bounce light, soft shadow and the glow of coves.
 */
export interface BakeEntry {
  /** Path under public/, relative to the page. */
  glb: string;
  hdr: string;
  /** Multiplier from Blender's bake values to three.js irradiance. */
  scale: number;
}

const BAKES = (manifest as { bakes: Record<string, BakeEntry> }).bakes;

export function hasBake(id: string): boolean {
  return id in BAKES;
}

interface Baked {
  geometries: Map<string, THREE.BufferGeometry>;
  lightMap: THREE.Texture;
  scale: number;
}

const loading = new Map<string, Promise<Baked>>();

function load(id: string): Promise<Baked> {
  let p = loading.get(id);
  if (p) return p;
  const entry = BAKES[id];
  p = Promise.all([new GLTFLoader().loadAsync(entry.glb), new HDRLoader().loadAsync(entry.hdr)]).then(([gltf, hdr]) => {
    hdr.flipY = false;
    hdr.channel = 1;
    hdr.colorSpace = THREE.LinearSRGBColorSpace;
    hdr.minFilter = THREE.LinearFilter;
    hdr.magFilter = THREE.LinearFilter;
    hdr.generateMipmaps = false;
    hdr.needsUpdate = true;
    const geometries = new Map<string, THREE.BufferGeometry>();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const key = (mesh.userData.key as string | undefined) ?? mesh.name.split(':')[1];
      if (!key || !mesh.geometry.getAttribute('uv1')) return;
      geometries.set(key, mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
    });
    return { geometries, lightMap: hdr, scale: entry.scale };
  });
  loading.set(id, p);
  return p;
}

/**
 * Applies a group's bake to the meshes under `root`. Returns how many meshes
 * took it; meshes whose shape changed since the bake keep live lighting.
 */
export async function applyBake(id: string, root: THREE.Object3D, envScale: number, gain = 1): Promise<number> {
  if (!hasBake(id)) return 0;
  const baked = await load(id);
  root.updateMatrixWorld(true);
  let applied = 0;
  root.traverse((obj) => {
    if (bakeRole(obj) !== 'receiver' || obj.userData.baked) return;
    const mesh = obj as THREE.Mesh;
    const world = baked.geometries.get(bakeKey(mesh));
    if (!world) return;
    const local = world.clone().applyMatrix4(mesh.matrixWorld.clone().invert());
    mesh.geometry = local;
    mesh.userData.baked = true;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat.lightMap !== baked.lightMap) {
      mat.lightMap = baked.lightMap;
      mat.lightMapIntensity = baked.scale * gain;
      // The lightmap now carries the diffuse fill; keep the environment for reflections only.
      mat.userData.envScale = (mat.userData.envScale ?? 1) * envScale;
      if (mat.envMap) mat.envMapIntensity *= envScale;
      mat.needsUpdate = true;
    }
    applied++;
  });
  return applied;
}
