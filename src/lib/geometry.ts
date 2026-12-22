import type { GroundLevel, Vec2 } from '../content/types';

/**
 * Floor-plan geometry helpers. All shapes are 2D on the x/z plane; north is -z.
 * Walls run clockwise seen from above, so when you stand inside a room facing a
 * wall, the wall runs from your left to your right.
 */

/** Rectangle centred on the origin. Walls: 0 north, 1 east, 2 south, 3 west. */
export function rectangle(width: number, depth: number): Vec2[] {
  const x = width / 2;
  const z = depth / 2;
  return [
    [-x, -z],
    [x, -z],
    [x, z],
    [-x, z],
  ];
}

/** A circle as a polygon, for colliders and outlines. */
export function circle(cx: number, cz: number, r: number, segments = 16): Vec2[] {
  return Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] as Vec2;
  });
}

/** Moves an outline by (dx, dz). */
export function offsetRect(outline: readonly Vec2[], dx: number, dz: number): Vec2[] {
  return outline.map(([x, z]) => [x + dx, z + dz]);
}

/** Centre and size of an axis-aligned outline. */
export function bounds(outline: readonly Vec2[]) {
  const xs = outline.map((p) => p[0]);
  const zs = outline.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  return { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ };
}

/**
 * Regular polygon with a flat wall facing north. Wall 0 is north and the rest
 * follow clockwise (for 8 sides: N, NE, E, SE, S, SW, W, NW).
 * @param apothem distance from the centre to the middle of each wall
 */
export function regularPolygon(sides: number, apothem: number): Vec2[] {
  const half = Math.PI / sides;
  const radius = apothem / Math.cos(half);
  const points: Vec2[] = [];
  for (let k = 0; k < sides; k++) {
    const angle = (k * 2 * Math.PI) / sides - half;
    points.push([radius * Math.sin(angle), -radius * Math.cos(angle)]);
  }
  return points;
}

export interface Wall {
  index: number;
  start: Vec2;
  end: Vec2;
  center: Vec2;
  length: number;
  /** Unit vector from start to end (the viewer's right when facing the wall). */
  dir: Vec2;
  /** Unit vector pointing into the room. */
  inward: Vec2;
  /** Rotation about Y that turns a plane's +Z face toward the room. */
  facingAngle: number;
}

/** Twice the signed area in the x/z plane: negative for clockwise seen from above (+y). */
export function signedArea2(polygon: readonly Vec2[]): number {
  let sum = 0;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    sum += a[0] * b[1] - b[0] * a[1];
  });
  return sum;
}

export function wallsOf(polygon: readonly Vec2[]): Wall[] {
  // Inward is taken from the winding, which also holds for non-convex rooms
  // (an apse, a cross plan) where the centroid can lie outside a wall's view.
  const ccwInXZ = signedArea2(polygon) > 0;
  return polygon.map((start, index) => {
    const end = polygon[(index + 1) % polygon.length];
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    const length = Math.hypot(dx, dz);
    const dir: Vec2 = [dx / length, dz / length];
    const center: Vec2 = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
    // In x/z coordinates a positive signed area has the interior on the left of each edge, at (-dz, dx).
    const inward: Vec2 = ccwInXZ ? [-dir[1], dir[0]] : [dir[1], -dir[0]];
    const facingAngle = Math.atan2(inward[0], inward[1]);
    return { index, start, end, center, length, dir, inward, facingAngle };
  });
}

/** Point on a wall: `offset` metres from its centre along it, `out` metres off it into the room. */
export function pointOnWall(wall: Wall, offset: number, out = 0): Vec2 {
  return [
    wall.center[0] + wall.dir[0] * offset + wall.inward[0] * out,
    wall.center[1] + wall.dir[1] * offset + wall.inward[1] * out,
  ];
}

export function polygonCentroid(polygon: readonly Vec2[]): Vec2 {
  let x = 0;
  let z = 0;
  for (const p of polygon) {
    x += p[0];
    z += p[1];
  }
  return [x / polygon.length, z / polygon.length];
}

export function pointInPolygon(point: Vec2, polygon: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i];
    const [xj, zj] = polygon[j];
    const crosses = zi > point[1] !== zj > point[1];
    if (crosses && point[0] < ((xj - xi) * (point[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Rigid placement of a room on the world plan. */
export interface Placement {
  position: Vec2;
  /** Radians about Y, counter-clockwise seen from above (three.js convention). */
  rotation: number;
}

export function toWorld(p: Vec2, placement: Placement): Vec2 {
  const c = Math.cos(placement.rotation);
  const s = Math.sin(placement.rotation);
  // three.js rotation about +Y maps (x, z) to (x·cos + z·sin, −x·sin + z·cos).
  return [p[0] * c + p[1] * s + placement.position[0], -p[0] * s + p[1] * c + placement.position[1]];
}

export function toLocal(p: Vec2, placement: Placement): Vec2 {
  const x = p[0] - placement.position[0];
  const z = p[1] - placement.position[1];
  const c = Math.cos(placement.rotation);
  const s = Math.sin(placement.rotation);
  return [x * c - z * s, x * s + z * c];
}

/** A wall segment in world space, used for collision. */
export interface Segment {
  a: Vec2;
  b: Vec2;
  /** Stops the feet, not the eye (BlockedArea.low). */
  low?: boolean;
}

/** Height of the ground at a local plan point: the first of `levels` that holds it (flat, or a ramp), else the floor, 0. */
export function levelHeight(local: Vec2, levels: readonly GroundLevel[]): number {
  for (const l of levels) {
    if (!pointInPolygon(local, l.outline)) continue;
    if (!l.ramp) return l.y;
    const { from, to, y1 } = l.ramp;
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const t = Math.min(1, Math.max(0, ((local[0] - from[0]) * dx + (local[1] - from[1]) * dz) / (dx * dx + dz * dz)));
    return l.y + (y1 - l.y) * t;
  }
  return 0;
}
