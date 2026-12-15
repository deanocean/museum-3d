/**
 * Writes bake/input/theater.json, the plan the Blender model of the theatre
 * (scripts/blender/theater.py) is built from, so the tiers, the stage and the
 * walkable outline in src/content/rooms/theater.ts always agree.
 *
 *   node --experimental-strip-types scripts/theater-spec.ts
 */
import { writeFileSync } from 'node:fs';
import { AISLE, CORRIDOR, FLATS, FLOOR, HOUSE, STAGE, STAGE_STAIRS, THEATER_OUTLINE, theater } from '../src/content/rooms/theater.ts';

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
    },
    null,
    1,
  ) + '\n',
);
console.log('wrote bake/input/theater.json');
