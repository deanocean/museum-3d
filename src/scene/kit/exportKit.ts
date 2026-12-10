import * as THREE from 'three';

/**
 * Debug-only: the layout of a "kit" (a set of parts rebuilt in detail in
 * Blender, such as the street's windows, doors and roofs) for a Blender script.
 *
 * The root is the object whose userData.kitRoot is `id`. Under it, every
 * object whose userData.kit is set is one part: its tag (type and sizes, as the
 * page's component knows them) and its matrix relative to the root. Every
 * other visible mesh goes out as plain triangles, so Blender can shade the
 * parts against the walls and ground they sit on. All coordinates are the
 * root's own (three.js, y up).
 */
export interface KitPart {
  tag: Record<string, unknown>;
  /** Column-major 4×4, part → root. */
  matrix: number[];
  /** Roofs and other parts given by their own triangles: positions in root space. */
  tris?: number[];
}

export interface KitExport {
  parts: KitPart[];
  /** Everything else, root space, as flat triangle soups per mesh. */
  context: { name: string; material: string; tris: number[] }[];
  /** Walls given a texture of their own (userData.facade): their tag and their triangles in UV space (metres). */
  facades: { tag: Record<string, unknown>; uvTris: number[] }[];
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;

function triangles(mesh: THREE.Mesh, toRoot: THREE.Matrix4): number[] {
  const g = mesh.geometry;
  const pos = g.getAttribute('position');
  if (!pos) return [];
  const m = new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
  const v = new THREE.Vector3();
  const out: number[] = [];
  const idx = g.getIndex();
  const n = idx ? idx.count : pos.count;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m);
    out.push(round(v.x), round(v.y), round(v.z));
  }
  return out;
}

function uvTriangles(mesh: THREE.Mesh): number[] {
  const g = mesh.geometry;
  const uv = g.getAttribute('uv');
  const idx = g.getIndex();
  const n = idx ? idx.count : uv.count;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = idx ? idx.getX(i) : i;
    out.push(round(uv.getX(k)), round(uv.getY(k)));
  }
  return out;
}

export function exportKit(scene: THREE.Scene, id: string): KitExport {
  scene.updateMatrixWorld(true);
  let root: THREE.Object3D | undefined;
  scene.traverse((o) => {
    if (o.userData.kitRoot === id) root = o;
  });
  if (!root) throw new Error(`No kit root "${id}"`);
  const toRoot = root.matrixWorld.clone().invert();
  const parts: KitPart[] = [];
  const context: KitExport['context'] = [];
  const facades: KitExport['facades'] = [];

  const walk = (o: THREE.Object3D, inPart: boolean) => {
    if (!o.visible) return;
    const tag = o.userData.kit as Record<string, unknown> | undefined;
    if (tag) {
      const m = new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld);
      const part: KitPart = { tag, matrix: m.elements.map(round) };
      if (tag.tris && (o as THREE.Mesh).isMesh) part.tris = triangles(o as THREE.Mesh, toRoot);
      parts.push(part);
    }
    const inside = inPart || !!tag;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && o.userData.facade) facades.push({ tag: o.userData.facade, uvTris: uvTriangles(mesh) });
    if (!inside && mesh.isMesh && !o.userData.kitSkip) {
      const mat = mesh.material as THREE.Material;
      if (!(mat as THREE.MeshStandardMaterial).alphaTest) context.push({ name: o.name, material: mat.name, tris: triangles(mesh, toRoot) });
    }
    for (const c of o.children) walk(c, inside);
  };
  walk(root, false);
  return { parts, context, facades };
}
