import { useMemo } from 'react';
import * as THREE from 'three';

/**
 * Walls with a texture of their own: each one painted whole, brick by brick,
 * by scripts/facade_paint.py (bond laid round its openings, a limewashed foot,
 * rain-streaks under its sills, repairs, soot), so no two walls repeat and the
 * dirt follows the building. The texture covers the wall's UV rectangle
 * (metres) exactly; the script reads that rectangle from the triangles that
 * scripts/export-kit.mjs writes for every mesh tagged userData.facade.
 *
 * ?nofacade: the walls keep their tiled materials (used when laying out).
 */
export interface FacadeTag {
  /** File name under public/models/facades/. */
  id: string;
  /** Palette: red (Vermeer's street), warm, cool, dark, yellow (de Hooch's), plaster. */
  tone: string;
  /** Height of the ground in the wall's UV v (metres), and of its limewashed foot above that (0: none). */
  base?: number;
  socle?: number;
  seed?: number;
}

export const NO_FACADE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nofacade');

const loader = new THREE.TextureLoader();
/** UV rectangle of a geometry (its own metres). */
function uvBox(geo: THREE.BufferGeometry) {
  const uv = geo.getAttribute('uv');
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i));
  }
  return { u0, v0, u1, v1 };
}

/**
 * The wall's own material, or `fallback` under ?nofacade. The mesh must carry
 * userData.facade = tag (so the layout export finds it).
 */
export function facadeMaterial(tag: FacadeTag, geo: THREE.BufferGeometry, fallback: THREE.Material): THREE.Material {
  if (NO_FACADE) return fallback;
  const { u0, v0, u1, v1 } = uvBox(geo);
  // One wall, one texture: loaded here, fitted to the wall's UV rectangle.
  const load = (f: string, srgb: boolean) => {
    const t = loader.load(`models/facades/${tag.id}${f}`);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    t.repeat.set(1 / (u1 - u0), 1 / (v1 - v0));
    t.offset.set(-u0 / (u1 - u0), -v0 / (v1 - v0));
    return t;
  };
  const m = new THREE.MeshStandardMaterial({ map: load('.jpg', true), normalMap: load('.n.jpg', false), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92 });
  m.name = `facade-${tag.id}`;
  return m;
}

type MeshProps = Omit<React.ComponentProps<'mesh'>, 'material' | 'geometry'>;

/**
 * The wall's thickness: its outer edge carried back `depth` metres (away from its face), so seen from the side, along
 * a gable's slope or up past a step it reads as a solid wall, not a sheet. Edges along the ground are left out.
 */
function edgeGeometry(geo: THREE.BufferGeometry, depth: number): THREE.BufferGeometry | null {
  const pos = geo.getAttribute('position');
  const index = geo.getIndex();
  if (!index) return null;
  const key = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  // Weld by position first: a shape's outline may repeat vertices.
  const weld = new Map<string, number>();
  const id: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)}`;
    if (!weld.has(k)) weld.set(k, i);
    id.push(weld.get(k)!);
  }
  const count = new Map<string, [number, number, number]>();
  for (let t = 0; t < index.count; t += 3) {
    const tri = [id[index.getX(t)], id[index.getX(t + 1)], id[index.getX(t + 2)]];
    for (let e = 0; e < 3; e++) {
      const a = tri[e];
      const b = tri[(e + 1) % 3];
      const k = key(a, b);
      const c = count.get(k);
      if (c) c[2]++;
      else count.set(k, [a, b, 1]);
    }
  }
  // Boundary edges keep the triangles' winding (a → b), so following them gives loops.
  const next = new Map<number, number>();
  for (const [a, b, n] of count.values()) if (n === 1) next.set(a, b);
  const loops: number[][] = [];
  const seen = new Set<number>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop: number[] = [];
    for (let v: number | undefined = start; v !== undefined && !seen.has(v); v = next.get(v)) {
      seen.add(v);
      loop.push(v);
    }
    if (loop.length > 2) loops.push(loop);
  }
  const area = (l: number[]) => l.reduce((s, v, i) => {
    const w = l[(i + 1) % l.length];
    return s + pos.getX(v) * pos.getY(w) - pos.getX(w) * pos.getY(v);
  }, 0) / 2;
  if (!loops.length) return null;
  const outer = loops.reduce((a, b) => (Math.abs(area(b)) > Math.abs(area(a)) ? b : a));
  let yMin = Infinity;
  for (const v of outer) yMin = Math.min(yMin, pos.getY(v));
  const P: number[] = [];
  const UV: number[] = [];
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i];
    const b = outer[(i + 1) % outer.length];
    const ax = pos.getX(a), ay = pos.getY(a), bx = pos.getX(b), by = pos.getY(b);
    if (Math.abs(ay - yMin) < 0.02 && Math.abs(by - yMin) < 0.02) continue;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-4) continue;
    // Face outward: the outline runs counter-clockwise seen from the front (+z), so outward is to each edge's right.
    P.push(ax, ay, 0, bx, by, -depth, bx, by, 0, ax, ay, 0, ax, ay, -depth, bx, by, -depth);
    if (Math.abs(by - ay) > Math.abs(bx - ax)) {
      // A vertical edge: courses run across its depth.
      UV.push(0, ay, depth, by, 0, by, 0, ay, depth, ay, depth, by);
    } else {
      UV.push(0, 0, len, depth, len, 0, 0, 0, 0, depth, len, depth);
    }
  }
  if (!P.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.computeVertexNormals();
  return g;
}

/** A mesh with a wall texture of its own (see facadeMaterial), and its thickness round its edge (depth 0: none). */
export function FacadeMesh({ tag, geometry, fallback, userData, depth = 0.26, ...props }: { tag: FacadeTag; geometry: THREE.BufferGeometry; fallback: THREE.Material; depth?: number } & MeshProps) {
  const material = useMemo(() => facadeMaterial(tag, geometry, fallback), [tag.id, geometry, fallback]); // eslint-disable-line react-hooks/exhaustive-deps
  const edge = useMemo(() => (depth > 0 ? edgeGeometry(geometry, depth) : null), [geometry, depth]);
  return (
    <mesh geometry={geometry} material={material} userData={{ ...userData, facade: tag }} {...props}>
      {edge && <mesh geometry={edge} material={fallback} castShadow receiveShadow />}
    </mesh>
  );
}

/** A w × h plane (UVs in metres) with a wall texture of its own. */
export function FacadePlane({ w, h, ...props }: { w: number; h: number; tag: FacadeTag; fallback: THREE.Material } & MeshProps) {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
    return g;
  }, [w, h]);
  return <FacadeMesh geometry={geometry} {...props} />;
}
