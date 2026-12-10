/**
 * Writes bake/input/street-facade.json, the plan of the Little Street's main
 * house front (src/scene/themes/delft/streetPlan.ts) for scripts/blender/street_facade.py.
 *
 * Usage: npx esbuild scripts/street-facade-spec.ts --bundle --platform=node --log-level=warning | node
 */
import { writeFileSync } from 'node:fs';
import { STREET } from '../src/content/rooms/figurative';
import { GABLE, HOUSE, NICHE, paintingToFacade, YARD } from '../src/scene/themes/delft/streetPlan';

const outline = GABLE.map(([u, v]) => paintingToFacade(u, v));
outline[0][1] = STREET.groundY;
outline[outline.length - 1][1] = STREET.groundY;
const spec = {
  ground: STREET.groundY,
  outline,
  house: HOUSE,
  niche: NICHE,
  yard: YARD,
  // Projecting string courses, after the painting: between the floors, and at the gable's shoulders.
  ledges: [paintingToFacade(0, 0.425)[1], paintingToFacade(0, 0.215)[1]],
  // Painting points of the anchor irons, as Street.tsx places them.
  anchors: [[0.55, 0.41], [0.86, 0.12], [0.69, 0.15], [0.98, 0.12], [0.75, 0.43]].map(([u, v]) => paintingToFacade(u, v)),
};
writeFileSync('bake/input/street-facade.json', JSON.stringify(spec, null, 1) + '\n');
console.log('wrote bake/input/street-facade.json');
