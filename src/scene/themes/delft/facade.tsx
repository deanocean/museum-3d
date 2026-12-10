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

/** A mesh with a wall texture of its own (see facadeMaterial). */
export function FacadeMesh({ tag, geometry, fallback, userData, ...props }: { tag: FacadeTag; geometry: THREE.BufferGeometry; fallback: THREE.Material } & MeshProps) {
  const material = useMemo(() => facadeMaterial(tag, geometry, fallback), [tag.id, geometry, fallback]); // eslint-disable-line react-hooks/exhaustive-deps
  return <mesh geometry={geometry} material={material} userData={{ ...userData, facade: tag }} {...props} />;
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
