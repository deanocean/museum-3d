import { MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';

/**
 * Many copies of one plant (or pad, or willow part) across the garden, drawn
 * as instanced meshes but only where the visitor can see them, and lighter
 * the farther they stand: each copy goes, every frame the view changes, to
 * the level of detail its distance asks for, or nowhere if it is out of view.
 * A mirrored scatter also keeps copies whose reflection in the pond is in view.
 */
export interface ScatterLevel {
  geometry: THREE.BufferGeometry;
  /** This level is used up to this distance (m) from the eye; the last level has no limit. */
  upTo: number;
}

export interface ScatterOptions {
  layer?: number;
  /** World height of the pond's mirror, when the copies are also drawn in it. */
  mirrorY?: number;
  colors?: THREE.Color[];
  /** Bounds of one copy before its matrix, when not the first level's own (say, a whole tree for each of its parts). */
  bounds?: THREE.Sphere;
}

/**
 * How far the visitor can see through the haze (m): copies farther than this
 * are lost in it, so they are not drawn at all. Set each frame from the fog
 * (GardenTheme); in the thick mist of the channel that is the whole pond.
 */
export const SCATTER_REACH = { far: Infinity };

const _v = new THREE.Vector3();
const _s = new THREE.Sphere();
const _frustum = new THREE.Frustum();
const _pv = new THREE.Matrix4();

export class Scatter extends THREE.Group {
  readonly levels: THREE.InstancedMesh[];
  private readonly limits: number[];
  private readonly matrices: THREE.Matrix4[];
  private readonly centres: THREE.Vector3[]; // local
  private readonly radii: number[];
  private readonly colors?: THREE.Color[];
  private readonly mirrorY?: number;
  private readonly lastView = new THREE.Matrix4();
  private readonly lastParent = new THREE.Matrix4();
  private lastFar = NaN;

  constructor(levels: ScatterLevel[], material: THREE.Material, matrices: THREE.Matrix4[], options: ScatterOptions = {}) {
    super();
    this.matrices = matrices;
    this.colors = options.colors;
    this.mirrorY = options.mirrorY;
    this.limits = levels.map((l, i) => (i === levels.length - 1 ? Infinity : l.upTo));
    const g = levels[0].geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const bs = options.bounds ?? g.boundingSphere!;
    this.centres = matrices.map((m) => bs.center.clone().applyMatrix4(m));
    this.radii = matrices.map((m) => bs.radius * m.getMaxScaleOnAxis());
    this.levels = levels.map((l) => {
      const mesh = new THREE.InstancedMesh(l.geometry, material, matrices.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (options.colors) {
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(matrices.length * 3), 3);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      }
      mesh.frustumCulled = false; // done here, per copy
      mesh.count = 0;
      mesh.visible = false;
      if (options.layer !== undefined) mesh.layers.set(options.layer);
      this.add(mesh);
      return mesh;
    });
    this.lastView.elements.fill(NaN);
  }

  /** Readies one copy at every level for an unseen first draw, whatever the eye would see; the next update sorts them afresh. */
  prime() {
    this.lastView.elements.fill(NaN);
    if (!this.matrices.length) return;
    for (const mesh of this.levels) {
      mesh.setMatrixAt(0, this.matrices[0]);
      if (this.colors) mesh.setColorAt(0, this.colors[0]);
      mesh.count = 1;
      mesh.visible = true;
    }
  }

  /** Sort the copies into levels for this eye; does nothing while neither the eye nor the scatter has moved. */
  update(camera: THREE.Camera) {
    const parent = this.matrixWorld;
    const far = SCATTER_REACH.far;
    if (this.lastView.equals(camera.matrixWorld) && this.lastParent.equals(parent) && far === this.lastFar) return;
    this.lastFar = far;
    this.lastView.copy(camera.matrixWorld);
    this.lastParent.copy(parent);
    _frustum.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const eye = camera.getWorldPosition(_v.clone());
    const scale = parent.getMaxScaleOnAxis();
    const counts = this.levels.map(() => 0);
    for (let i = 0; i < this.matrices.length; i++) {
      _s.center.copy(this.centres[i]).applyMatrix4(parent);
      _s.radius = this.radii[i] * scale;
      let seen = _frustum.intersectsSphere(_s);
      const d = _s.center.distanceTo(eye) - _s.radius;
      if (d > far) continue;
      if (!seen && this.mirrorY !== undefined) {
        _s.center.y = 2 * this.mirrorY - _s.center.y;
        seen = _frustum.intersectsSphere(_s);
      }
      if (!seen) continue;
      let k = 0;
      while (d > this.limits[k]) k++;
      const mesh = this.levels[k];
      mesh.setMatrixAt(counts[k], this.matrices[i]);
      if (this.colors) mesh.setColorAt(counts[k], this.colors[i]);
      counts[k]++;
    }
    this.levels.forEach((mesh, k) => {
      mesh.count = counts[k];
      mesh.visible = counts[k] > 0;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, counts[k] * 16);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, counts[k] * 3);
        mesh.instanceColor.needsUpdate = true;
      }
    });
  }
}

/** Every Scatter under a root, updated for one eye. */
export function updateScatters(root: THREE.Object3D, camera: THREE.Camera) {
  for (let o: THREE.Object3D | null = root; o; o = o.parent) if (!o.visible) return;
  root.traverseVisible((o) => {
    if (o instanceof Scatter) o.update(camera);
  });
}

/** Readies every Scatter under a root for its first, unseen draw (Scatter.prime). */
export function primeScatters(root: THREE.Object3D) {
  root.traverse((o) => {
    if (o instanceof Scatter) o.prime();
  });
}

/**
 * A lighter copy of a geometry, keeping about `ratio` of its triangles (meshoptimizer);
 * each leaf keeps its outline roughly, so a far bush stays as full, only coarser.
 * Needs MeshoptSimplifier.ready to have resolved (see simplifierReady).
 */
export function simplified(geometry: THREE.BufferGeometry, ratio: number, error = 0.02): THREE.BufferGeometry {
  if (!MeshoptSimplifier.supported) return geometry;
  const pos = geometry.getAttribute('position');
  if (!(pos instanceof THREE.BufferAttribute) || !(pos.array instanceof Float32Array)) return geometry;
  const src = geometry.index ? Uint32Array.from(geometry.index.array) : Uint32Array.from({ length: pos.count }, (_, i) => i);
  const target = Math.max(3, Math.floor((src.length * ratio) / 3) * 3);
  const [indices] = MeshoptSimplifier.simplify(src, pos.array, 3, target, error, []);
  if (indices.length >= src.length * 0.95) return geometry;
  const out = geometry.clone();
  out.setIndex(new THREE.BufferAttribute(indices, 1));
  return out;
}

export const simplifierReady: Promise<void> = MeshoptSimplifier.ready;
