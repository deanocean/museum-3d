import * as THREE from 'three';
import { loadGltf } from '../../lib/loadGltf';
import manifest from '../../content/generated/bake-manifest.json';
import { followMaps } from '../../lib/scannedMaterial';
import { bakeKey, bakeRole } from './bakeKey';

/**
 * Lighting baked in Blender (scripts/blender/bake_room.py): for each bake
 * group, a glTF of its meshes carrying a second UV set laid out on one
 * lightmap atlas, and that atlas as an 8-bit sRGB PNG of the light that
 * reaches each surface indirectly and from the room's glowing surfaces
 * (scripts/bake-to-web.mjs converts Blender's .glb/.hdr into these).
 *
 * At runtime the page's own meshes are matched to the baked ones by bakeKey;
 * each match takes the baked geometry (same shape, plus the lightmap UVs) and
 * the atlas as its lightMap. Painting spotlights stay live, so the bake holds
 * only what they cannot do: bounce light, soft shadow and the glow of coves.
 */
export interface BakeEntry {
  /** Path under public/, relative to the page. */
  gltf: string;
  lightMap: string;
  /** Multiplier from the PNG's linear 0..1 values to three.js irradiance. */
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
  p = Promise.all([loadGltf(entry.gltf), new THREE.TextureLoader().loadAsync(entry.lightMap)]).then(([gltf, map]) => {
    map.flipY = false;
    map.channel = 1;
    map.colorSpace = THREE.SRGBColorSpace;
    map.minFilter = THREE.LinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.generateMipmaps = false;
    map.needsUpdate = true;
    const geometries = new Map<string, THREE.BufferGeometry>();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const key = (mesh.userData.key as string | undefined) ?? mesh.name.split(':')[1];
      if (!key || !mesh.geometry.getAttribute('uv1')) return;
      geometries.set(key, mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
    });
    return { geometries, lightMap: map, scale: entry.scale };
  });
  loading.set(id, p);
  return p;
}

/**
 * A baked mesh keeps its baked geometry and material. React may hand a mesh its
 * own geometry or material again when its component renders anew (a memo
 * rebuilt, a prop changed); the plain geometry has no lightmap UVs, so the
 * lightmapped material would read black there. Before each draw, put the baked
 * ones back.
 */
// Kept here, not in userData: React replaces a mesh's userData when it renders anew.
const keeping = new Map<THREE.Mesh, { geometry: THREE.BufferGeometry; material?: THREE.Material }>();
function keepBaked(mesh: THREE.Mesh) {
  keeping.set(mesh, { geometry: mesh.geometry });
}

/** Called once a frame, before drawing (see useGroupBake). */
export function restoreBaked() {
  for (const [mesh, { geometry, material }] of keeping) {
    // Unmounted with its room: let it go.
    if (!mesh.parent) {
      keeping.delete(mesh);
      continue;
    }
    if (mesh.geometry !== geometry) mesh.geometry = geometry;
    if (material && mesh.material !== material) mesh.material = material;
  }
}

/** `?nobake` shows live lighting only; scripts/export-bake.mjs needs the page's own geometry. */
const DISABLED = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nobake');

/**
 * Applies a group's bake to the meshes under `root`. Returns how many meshes
 * took it; meshes whose shape changed since the bake keep live lighting.
 *
 * Baked meshes get their own copy of their material carrying the lightmap, so
 * a mesh that shares the material but found no match is never lightmapped
 * with UVs it does not have.
 */
export async function applyBake(id: string, root: THREE.Object3D, envScale: number, gain = 1, full = false): Promise<number> {
  if (DISABLED || !hasBake(id)) return 0;
  const baked = await load(id);
  root.updateMatrixWorld(true);
  const copies = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  let applied = 0;
  let missed = 0;
  root.traverse((obj) => {
    if (bakeRole(obj) !== 'receiver' || obj.userData.baked) return;
    const mesh = obj as THREE.Mesh;
    const key = bakeKey(mesh);
    const world = baked.geometries.get(key);
    if (!world) {
      missed++;
      return;
    }
    const old = mesh.geometry;
    mesh.geometry = world.applyMatrix4(mesh.matrixWorld.clone().invert());
    baked.geometries.delete(key);
    if (!old.userData.shared) old.dispose();
    keepBaked(mesh);
    mesh.userData.baked = true;
    mesh.userData.bakeKey = key;

    const source = mesh.material as THREE.MeshStandardMaterial;
    let copy = copies.get(source);
    if (!copy) {
      copy = source.clone();
      followMaps(source, copy);
      copy.lightMap = baked.lightMap;
      copy.lightMapIntensity = baked.scale * gain;
      // The lightmap now carries the diffuse fill; the environment stays mostly for reflections.
      copy.userData.envScale = (source.userData.envScale ?? 1) * envScale;
      copy.envMap = source.envMap;
      copy.envMapIntensity = source.envMapIntensity * envScale;
      if (full) bakedDiffuseOnly(copy, source);
      copies.set(source, copy);
    }
    mesh.material = copy;
    keeping.get(mesh)!.material = copy;
    applied++;
  });
  if (missed) console.warn(`[bake] ${id}: ${missed} meshes changed since the bake and keep live light; re-run scripts/export-bake.mjs`);
  return applied;
}

/**
 * For a full bake (BakeSettings.mode 'full'): the lightmap is all the diffuse
 * light the surface gets, sun and sky through the windows and their bounce. Live
 * lights then add only their specular highlights, and the environment only its
 * reflections, so nothing is lit twice.
 */
/** three.js's light loop without its area lights (three writes the light counts into the source, so a #define cannot drop them). */
const LIGHTS_BEGIN_NO_AREA = THREE.ShaderChunk.lights_fragment_begin.replace(/#if \( NUM_RECT_AREA_LIGHTS > 0 \)[\s\S]*?#pragma unroll_loop_end\s*#endif/, '');
if (LIGHTS_BEGIN_NO_AREA === THREE.ShaderChunk.lights_fragment_begin) console.warn('[bake] could not drop area lights from the light loop');

function bakedDiffuseOnly(mat: THREE.MeshStandardMaterial, source: THREE.Material) {
  // A material's own shader edits (e.g. weathering) are kept: clone() does not carry them over.
  const own = source.onBeforeCompile.bind(source);
  const ownKey = source.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    own(shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      // Area lights stand for daylight the bake already holds, and pass through walls: none of their light, not even a sheen.
      .replace('#include <lights_fragment_begin>', LIGHTS_BEGIN_NO_AREA)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#ifdef USE_LIGHTMAP\n  irradiance = lightMapIrradiance;\n#endif\n  reflectedLight.directDiffuse = vec3(0.0);')
      // Kept dim rather than none: it only feeds the specular's multiple-scattering term.
      .replace('#include <lights_fragment_end>', 'iblIrradiance *= 0.25;\n#include <lights_fragment_end>');
  };
  mat.customProgramCacheKey = () => 'baked-full|' + ownKey;
  mat.needsUpdate = true;
}

/**
 * In a fully baked room, the things left out of the bake (small and scanned
 * models, see tooFineToBake) keep live light; but the room's area lights pass
 * through walls and cast no shadow, so they would light these brighter than
 * anything around them. Their area light is cut to a share (the window's
 * light still reaches the table under it, the bake's walls stay the brighter).
 */
export function liveWithDimAreaLights(root: THREE.Object3D): number {
  let n = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || obj.userData.baked || obj.userData.noAreaLights || bakeRole(obj) !== 'occluder') return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (Array.isArray(mesh.material) || !mat.isMeshStandardMaterial) return;
    let copy = noAreaCopies.get(mat);
    if (!copy) {
      copy = mat.clone();
      followMaps(mat, copy);
      const own = mat.onBeforeCompile.bind(mat);
      const ownKey = mat.customProgramCacheKey();
      copy.onBeforeCompile = (shader, renderer) => {
        own(shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', LIGHTS_BEGIN_DIM_AREA);
      };
      copy.customProgramCacheKey = () => 'dim-area-lights|' + ownKey;
      noAreaCopies.set(mat, copy);
    }
    mesh.material = copy;
    obj.userData.noAreaLights = true;
    n++;
  });
  return n;
}
const LIGHTS_BEGIN_DIM_AREA = THREE.ShaderChunk.lights_fragment_begin.replace('rectAreaLight = rectAreaLights[ i ];', 'rectAreaLight = rectAreaLights[ i ];\n\t\trectAreaLight.color *= 0.45;');
const noAreaCopies = new WeakMap<THREE.Material, THREE.MeshStandardMaterial>();
