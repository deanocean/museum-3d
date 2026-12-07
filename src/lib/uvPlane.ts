import * as THREE from 'three';

/**
 * A plane whose UVs are measured in metres / tile, so a texture keeps the same
 * physical scale on every wall piece and lines up across neighbouring pieces.
 * @param uStart where this piece starts along its wall, in metres
 */
export function metricPlane(width: number, height: number, tile: number, uStart = 0, vStart = 0): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uStart + uv.getX(i) * width) / tile, (vStart + uv.getY(i) * height) / tile);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Floor from a floor-plan outline (x, z), facing up, with metric UVs.
 * For a ceiling, reuse it at ceiling height with a BackSide material.
 */
export function outlineGeometry(
  outline: readonly (readonly [number, number])[],
  tile: number,
  holes: THREE.Path[] = [],
): THREE.BufferGeometry {
  // Shape lives in x/y; rotating −90° about X maps shape y to world −z, so pass −z.
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  shape.holes.push(...holes);
  const geo = new THREE.ShapeGeometry(shape, 24);
  geo.rotateX(-Math.PI / 2);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
  uv.needsUpdate = true;
  return geo;
}
