/**
 * Writes bake/input/theater.json, the plan the Blender model of the theatre
 * (scripts/blender/theater.py) is built from, so the tiers, the stage and the
 * walkable outline in src/content/rooms/theater.ts always agree.
 *
 *   node --experimental-strip-types scripts/theater-spec.ts
 */
import { writeFileSync } from 'node:fs';
import { AISLE, CORRIDOR, FLATS, FLOOR, HOUSE, STAGE, STAGE_STAIRS, THEATER_OUTLINE, WALL, theater } from '../src/content/rooms/theater.ts';
import { PAINTINGS } from '../src/content/paintings.ts';

// As src/world/world.ts hangs them (EYE_LEVEL, MIN_BOTTOM_CLEARANCE): where each work hangs, so the
// model can give each its bay (a panel, a gilt surround, a ledge) and the Night Watch its inner frame.
const EYE_LEVEL = 1.55;
const MIN_BOTTOM = 0.45;
const walls: Record<number, { x0: number; z0: number; x1: number; z1: number }> = {};
for (const w of [WALL.stageWest, WALL.back, WALL.stageEast]) {
  const [a, b] = [THEATER_OUTLINE[w], THEATER_OUTLINE[(w + 1) % THEATER_OUTLINE.length]];
  walls[w] = { x0: a[0], z0: a[1], x1: b[0], z1: b[1] };
}
const hung = theater.paintings.map((spot) => {
  const p = PAINTINGS.find((q) => q.id === spot.paintingId)!;
  const w = walls[spot.wall];
  const len = Math.hypot(w.x1 - w.x0, w.z1 - w.z0);
  const dir = [(w.x1 - w.x0) / len, (w.z1 - w.z0) / len];
  const c = [(w.x0 + w.x1) / 2 + dir[0] * spot.offset, (w.z0 + w.z1) / 2 + dir[1] * spot.offset];
  const width = p.sizeCm.w / 100;
  const height = p.sizeCm.h / 100;
  const y = spot.centerHeight ?? Math.max(EYE_LEVEL, height / 2 + MIN_BOTTOM);
  return { id: p.id, wall: spot.wall === WALL.back ? 'back' : spot.wall === WALL.stageWest ? 'west' : 'east', at: c, y, width, height };
});

writeFileSync(
  'bake/input/theater.json',
  JSON.stringify(
    {
      house: HOUSE,
      stage: STAGE,
      flats: FLATS,
      floor: FLOOR,
      aisle: AISLE,
      stageStairs: STAGE_STAIRS,
      corridor: CORRIDOR,
      door: theater.doorways[0],
      outline: THEATER_OUTLINE,
      paintings: hung,
    },
    null,
    1,
  ) + '\n',
);
console.log('wrote bake/input/theater.json');
