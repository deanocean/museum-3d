import { FLATS, HOUSE, STAGE } from '../../../content/rooms/theater';

/**
 * The theatre's lighting cues. Each painting is lit only by its own light (theme entry's
 * spot.custom); where the visitor stands picks a cue, and the whole house changes to it the way a
 * Baroque stage changed its light between scenes (candles shuttered, the next scene's lamps
 * uncovered): the house and the footlights go down, that bay's own light comes up.
 *
 *   house       in the auditorium: chandeliers and footlights up, the Night Watch lit far off
 *               at the back, the bays dark
 *   forestage   up on the boards before the first flats: the footlights and wing lights brighter,
 *               the house a little down, as when the curtain is up
 *   L1 … R2     in a bay between the wing flats: only that painting's light (and a glimmer
 *               on the Night Watch beyond)
 *   nightWatch  before the backdrop
 */
export type CueId = 'house' | 'forestage' | 'L1' | 'R1' | 'L2' | 'R2' | 'nightWatch';

export const BAY_PAINTING: Record<Exclude<CueId, 'house' | 'forestage' | 'nightWatch'>, string> = {
  L1: 'calling-st-matthew',
  R1: 'judith-maidservant',
  L2: 'penitent-magdalen',
  R2: 'las-meninas',
};
export const NIGHT_WATCH = 'night-watch';
export const THEATER_PAINTINGS = [...Object.values(BAY_PAINTING), NIGHT_WATCH];

export interface Cue {
  /** Each baked layer's strength, as a share of its full level (BAKE in TheaterTheme). */
  house: number;
  stage: number;
  /** Each painting's own light, as a share of its full strength (1 when absent: off is 0). */
  works: Record<string, number>;
}

/** Out of their scene the bays keep a glimmer, so a dark bay reads as waiting, not as missing. */
const IDLE = Object.fromEntries(Object.values(BAY_PAINTING).map((id) => [id, 0.1]));

const bay = (id: string): Cue => ({ house: 0.3, stage: 0.12, works: { [id]: 1, [NIGHT_WATCH]: 0.22 } });

export const CUES: Record<CueId, Cue> = {
  house: { house: 1, stage: 1, works: { ...IDLE, [NIGHT_WATCH]: 1.3 } },
  forestage: { house: 0.7, stage: 1.6, works: { ...IDLE, [NIGHT_WATCH]: 1.3 } },
  L1: bay(BAY_PAINTING.L1),
  R1: bay(BAY_PAINTING.R1),
  L2: bay(BAY_PAINTING.L2),
  R2: bay(BAY_PAINTING.R2),
  // Arriving, the stage is still lit round the visitor; then the house's candles go out one by one,
  // and last the stage's, until only the painting is left (TheaterTheme, candleOut).
  nightWatch: { house: 0.75, stage: 1.4, works: { [NIGHT_WATCH]: 1.2 } },
};

/**
 * The cue for a room-local standpoint. lookX is the x of the view direction: in the middle of the
 * stage, between a pair of bays, the one looked at wins.
 */
export function cueAt(x: number, z: number, lookX: number, prev: CueId): CueId {
  const [f1, f2, f3] = FLATS.z;
  if (z > STAGE.front) return 'house';
  if (z > f1 + 0.4) return 'forestage';
  const dx = x - HOUSE.cx;
  // Past the last pair of flats, or in the middle of the back pair looking down the stage at it.
  if (z < f3 + 0.3 || (z < f2 && Math.abs(dx) < 1.2 && Math.abs(lookX) < 0.35)) return 'nightWatch';
  const row = z > f2 ? 1 : 2;
  let west: boolean;
  if (Math.abs(dx) > 1.2) west = dx < 0;
  else if (Math.abs(lookX) > 0.35) west = lookX < 0;
  else if (prev.length === 2 && prev.endsWith(String(row))) return prev;
  else west = dx < 0;
  return `${west ? 'L' : 'R'}${row}` as CueId;
}
