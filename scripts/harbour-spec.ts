/**
 * Writes bake/input/harbour.json, the plan the Blender model of the harbour
 * (scripts/blender/harbour.py) is built from (src/content/rooms/harbour.ts).
 *
 *   npx esbuild scripts/harbour-spec.ts --bundle --platform=node --log-level=warning | node
 */
import { writeFileSync } from 'node:fs';
import { HARBOUR } from '../src/content/rooms/harbour';

writeFileSync('bake/input/harbour.json', JSON.stringify(HARBOUR, null, 1) + '\n');
console.log('wrote bake/input/harbour.json');
