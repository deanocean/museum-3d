/**
 * Writes bake/input/temple.json, the plan the Blender model of the sanctuary
 * (scripts/blender/temple.py) is built from, so the building and the walkable
 * outline in src/content/rooms/temple.ts always agree.
 *
 *   node --experimental-strip-types scripts/temple-spec.ts
 */
import { writeFileSync } from 'node:fs';
import { ARM, CHAPEL, CROSSING, DAIS, FRESCO, NAVE, VESTIBULE } from '../src/content/rooms/temple.ts';

writeFileSync('bake/input/temple.json', JSON.stringify({ nave: NAVE, crossing: CROSSING, arm: ARM, vestibule: VESTIBULE, chapel: CHAPEL, dais: DAIS, fresco: FRESCO }, null, 1) + '\n');
console.log('wrote bake/input/temple.json');
