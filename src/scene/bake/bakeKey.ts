import * as THREE from 'three';

/**
 * Identifies a mesh by its shape where it stands: a hash of its world-space
 * vertex positions (to the millimetre), its UVs and normals, and its vertex count.
 *
 * The baked lighting for a room is matched to meshes by this key, so nothing
 * has to be named by hand, and a mesh whose geometry changed since the bake
 * simply finds no match and keeps the live lighting instead of a wrong lightmap.
 */
export function bakeKey(mesh: THREE.Mesh): string {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute('position');
  const v = new THREE.Vector3();
  let h = 0x811c9dc5;
  const mix = (n: number) => {
    h ^= n & 0xffff;
    h = Math.imul(h, 0x01000193);
    h ^= n >>> 16;
    h = Math.imul(h, 0x01000193);
  };
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    mix(Math.round(v.x * 1000));
    mix(Math.round(v.y * 1000));
    mix(Math.round(v.z * 1000));
  }
  // UVs and normals too: the baked geometry replaces them, so a change to either must also miss.
  for (const name of ['uv', 'normal']) {
    const a = mesh.geometry.getAttribute(name);
    if (!a) continue;
    for (let i = 0; i < a.count * a.itemSize; i++) mix(Math.round((a.array as ArrayLike<number>)[i] * 1000));
  }
  return `${pos.count.toString(36)}_${(h >>> 0).toString(36)}`;
}

/** How a mesh takes part in a bake. */
export type BakeRole = 'receiver' | 'occluder' | 'emitter' | 'skip';

/**
 * Receivers get a lightmap: opaque standard materials (walls, floors, mouldings),
 * except, in a full bake, small or finely modelled meshes (see tooFineToBake), which are occluders.
 * Emitters light the bake: unlit glowing strips and anything tagged with
 * userData.bakeEmit (the star dome). Occluders only cast shadow and bounce
 * light: anything tagged userData.bake = 'occluder' (paintings and frames,
 * which stay lit live). Everything else (water, text, motes) is left out.
 */
export function bakeRole(obj: THREE.Object3D): BakeRole {
  const mesh = obj as THREE.Mesh;
  if (!mesh.isMesh || !mesh.visible) return 'skip';
  let o: THREE.Object3D | null = mesh;
  let full = false;
  while (o) {
    if (o.userData.bake === 'occluder') return 'occluder';
    if (o.userData.bake === 'skip') return 'skip';
    if (o.userData.bakeSettings?.mode === 'full') full = true;
    o = o.parent;
  }
  if (mesh.userData.bakeEmit) return 'emitter';
  const mat = mesh.material as THREE.Material;
  if (Array.isArray(mesh.material)) return 'skip';
  if ((mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) return mat.transparent && (mat as THREE.MeshBasicMaterial).map ? 'skip' : 'emitter';
  // Cut-out leaves would bake as solid sheets (the bake sees no alpha): in a full bake they stay out and keep live light.
  if (full && mat.alphaTest > 0) return 'skip';
  if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial && !mat.transparent) return full && tooFineToBake(mesh) ? 'occluder' : 'receiver';
  return 'skip';
}

/**
 * Small or finely modelled things (a jug, a loaf, a scanned model) would spend a
 * lightmap atlas on island margins: they only cast shadow and bounce light in
 * the bake, and keep live light themselves.
 */
export function tooFineToBake(mesh: THREE.Mesh): boolean {
  const g = mesh.geometry;
  const tris = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  if (tris > 3000) return true;
  g.computeBoundingBox();
  const scale = mesh.getWorldScale(new THREE.Vector3());
  const size = g.boundingBox!.getSize(new THREE.Vector3()).multiply(new THREE.Vector3(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z)));
  return Math.max(size.x, size.y, size.z) < 0.3;
}

