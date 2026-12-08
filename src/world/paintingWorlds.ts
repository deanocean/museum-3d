import type { Vec2 } from '../content/types';
import { PAINTING_WORLDS } from '../content/worlds';
import type { PaintingWorldDef } from '../content/worlds/types';
import type { Segment } from '../lib/geometry';

/** Height of the visitor's eye, metres (kept equal to the player's EYE_HEIGHT). */
export const VISITOR_EYE = 1.65;

/**
 * Where each painted world sits on the world plan: far east of the museum,
 * beyond the camera's far plane from any room, so the two never see each
 * other. The painter's eye stands at the origin's x/z, at the visitor's eye
 * height; the painted floor sits lower or higher to match.
 */
const WORLD_ORIGIN_X = 1000;
const WORLD_SPACING = 100;

export interface PlacedWorld {
  def: PaintingWorldDef;
  /** World position of the painter's eye (x, z); y is VISITOR_EYE. */
  eye: Vec2;
  /** World y of the painted floor. */
  floorY: number;
}

export const PLACED_WORLDS: readonly PlacedWorld[] = PAINTING_WORLDS.map((def, i) => ({
  def,
  eye: [WORLD_ORIGIN_X + i * WORLD_SPACING, 0],
  floorY: VISITOR_EYE - def.camera.eyeHeight,
}));

/** A point in a world's painter frame, in world coordinates. */
export function painterToWorld(w: PlacedWorld, p: readonly [number, number, number]): [number, number, number] {
  return [w.eye[0] + p[0], w.floorY + p[1], w.eye[1] + p[2]];
}

/** The painted world containing a world point, if any (by its walkable outline, generously). */
export function worldAt(point: Vec2): PlacedWorld | null {
  for (const w of PLACED_WORLDS) {
    const x = point[0] - w.eye[0];
    const z = point[1] - w.eye[1];
    if (Math.abs(x) < WORLD_SPACING / 2 && Math.abs(z) < WORLD_SPACING / 2) return w;
  }
  return null;
}

/** The walls of every painted world: the edges of its walkable outline. */
export function paintingWorldColliders(): Segment[] {
  return PLACED_WORLDS.flatMap((w) =>
    w.def.walkable.map((p, i) => {
      const q = w.def.walkable[(i + 1) % w.def.walkable.length];
      return { a: [w.eye[0] + p[0], w.eye[1] + p[1]] as Vec2, b: [w.eye[0] + q[0], w.eye[1] + q[1]] as Vec2 };
    }),
  );
}
