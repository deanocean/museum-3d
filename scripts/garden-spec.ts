/**
 * Writes bake/input/garden.json, the plan the Blender model of the garden
 * (scripts/blender/garden.py) is built from, so boards, banks and the
 * walkable outline in src/content/rooms/garden.ts always agree.
 *
 *   npx esbuild scripts/garden-spec.ts --bundle --platform=node --log-level=warning | node
 */
import { writeFileSync } from 'node:fs';
import { GARDEN, GARDEN_OUTLINE } from '../src/content/rooms/garden';

/** The basin at the channel's head, cut into the south bank: lost in the mist now that the harbour is a place of its own (harbour.ts), but the banks are shaped round it. */
const harbour = {
  terrace: { x0: -1.8, x1: 1.8, z0: 15.2, z1: 16 },
  stairs: { x0: -1.8, x1: 1.8, z0: 13.8, z1: 15.2, steps: 4 },
  quay: { x0: -2.6, x1: 2.2, z0: 11.6, z1: 13.8 },
  arch: 11.95,
};
writeFileSync('bake/input/garden.json', JSON.stringify({ ...GARDEN, harbour, outline: GARDEN_OUTLINE }, null, 1) + '\n');
console.log('wrote bake/input/garden.json');
