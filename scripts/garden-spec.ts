/**
 * Writes bake/input/garden.json, the plan the Blender model of the garden
 * (scripts/blender/garden.py) is built from, so boards, banks and the
 * walkable outline in src/content/rooms/garden.ts always agree.
 *
 *   npx esbuild scripts/garden-spec.ts --bundle --platform=node --log-level=warning | node
 */
import { writeFileSync } from 'node:fs';
import { GARDEN, GARDEN_OUTLINE } from '../src/content/rooms/garden';

writeFileSync('bake/input/garden.json', JSON.stringify({ ...GARDEN, outline: GARDEN_OUTLINE }, null, 1) + '\n');
console.log('wrote bake/input/garden.json');
