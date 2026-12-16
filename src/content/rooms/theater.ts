import type { BlockedArea, GroundLevel, RoomDef, Vec2 } from '../types';

/**
 * Gallery V — the theatre of light (光影劇場), Baroque chiaroscuro.
 *
 * A wooden Baroque theatre (after the Teatro Farnese) standing in darkness.
 * From the lobby a dark corridor climbs to the top of the auditorium; the
 * visitor comes out high at the back of a horseshoe of empty tiers, the lit
 * stage far ahead with Rembrandt's *Night Watch* hung as its backdrop. An
 * aisle goes down through the tiers to the orchestra floor, steps go up onto
 * the stage, and between the stage's wing flats four bays each hold one work,
 * lit only by that painting's own light (a raking beam, a candle). The walk
 * ends at the *Night Watch*; turning round, the visitor sees the dark house
 * from the stage.
 *
 * Local plan (metres, north is −z), the doorway in the south edge at z = 0:
 *
 *            ┌──────── Night Watch (back wall) ────────┐  z −47
 *            │  upstage                                │
 *            ├──┐  L2 La Tour      ┌──┐  R2 Velázquez ┌┤  flats at z −41, −36, −31
 *            ├──┘  L1 Caravaggio   └──┘  R1 Artemisia └┤
 *            │  forestage, footlights                  │
 *      ┌─────┴──╴proscenium (opening 12 m)╶─────┴─────┐  z −27
 *      │ tiers │      orchestra (−1.2 m)       │ tiers │
 *       ╲ tiers ╲_________ aisle ____________╱ tiers ╱    centre (0, −17)
 *         ╲____ top walkway (+1.2 m) _____╱
 *                     │ corridor │                          z −6 … 0, climbing
 *                     └─ door ──┘                           z 0
 *
 * The house and stage stand 3 m east of the corridor's line (HOUSE.cx), clear
 * of the garden's far west arm; the corridor comes out at the top walkway a
 * little west of the house's axis.
 *
 * Heights: the corridor climbs from the lobby's level (0) to the top
 * walkway (+1.2); the tiers step down to the orchestra (−1.2); steps in the
 * middle go back up onto the stage, at 0.
 */

/** Centre of the horseshoe of tiers, and its radii: orchestra edge, top tier, outer wall. */
export const HOUSE = { cx: 3, cz: -17, rOrchestra: 5, rTop: 9.8, rWall: 11 } as const;
/** The proscenium line, the stage's side walls and its back wall. */
export const STAGE = { front: -27, halfWidth: 8, back: -47, opening: 6 } as const;
/** Wing flats: depth of each pair, and how far in from the side wall each reaches. */
export const FLATS = { z: [-31, -36, -41], inner: 5 } as const;
/** Floor heights: top walkway, orchestra, stage. */
export const FLOOR = { top: 1.2, orchestra: -1.2, stage: 0 } as const;
/** The way through the tiers, and the steps up onto the stage. */
export const AISLE = { halfWidth: 0.8 } as const;
export const STAGE_STAIRS = { halfWidth: 1.6, z0: -25, z1: STAGE.front } as const;
export const CORRIDOR = { halfWidth: 1.5, rampFrom: -1, rampTo: -4.5 } as const;

const arc = (r: number, from: number, to: number, steps: number): Vec2[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [HOUSE.cx - r * Math.cos(a), HOUSE.cz + r * Math.sin(a)] as Vec2;
  });
/** Angle (from the west, degrees) where the house wall meets the corridor's side at x. */
const joinAngle = (x: number) => (Math.acos((HOUSE.cx - x) / HOUSE.rWall) * 180) / Math.PI;

const { front: SF, back: SB } = STAGE;
/** The stage's side walls, east and west (the house and stage sit east of the corridor's line). */
const SX0 = HOUSE.cx - STAGE.halfWidth;
const SX1 = HOUSE.cx + STAGE.halfWidth;
const HX0 = HOUSE.cx - HOUSE.rWall;
const HX1 = HOUSE.cx + HOUSE.rWall;

export const THEATER_OUTLINE: readonly Vec2[] = [
  [-CORRIDOR.halfWidth, 0],
  // West half of the house wall, from the corridor round to the west arm.
  ...arc(HOUSE.rWall, joinAngle(-CORRIDOR.halfWidth), 0, 6),
  [HX0, SF],
  [SX0, SF],
  [SX0, SB], // wall 9: stage, west side
  [SX1, SB], // wall 10: back wall
  [SX1, SF], // wall 11: stage, east side
  [HX1, SF],
  ...arc(HOUSE.rWall, 180, joinAngle(CORRIDOR.halfWidth), 6),
  [CORRIDOR.halfWidth, 0],
];

/** Wall indices in THEATER_OUTLINE (see the plan above). */
export const WALL = { stageWest: 9, back: 10, stageEast: 11, door: 21 } as const;

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  [x0, z0],
  [x0, z1],
  [x1, z1],
  [x1, z0],
];

/** Half of the horseshoe of tiers (west when sign = −1), leaving the aisle open: arc band plus the straight arm. */
function tierBand(sign: 1 | -1): Vec2[] {
  // From just inside the orchestra's edge: the balustrade round the orchestra stands there.
  const { rTop: r1, cz } = HOUSE;
  const r0 = HOUSE.rOrchestra - 0.3;
  const a0 = (Math.asin(AISLE.halfWidth / r0) * 180) / Math.PI;
  const a1 = (Math.asin(AISLE.halfWidth / r1) * 180) / Math.PI;
  // Angles measured from the house's axis toward this side.
  const outer: Vec2[] = Array.from({ length: 9 }, (_, i) => {
    const a = ((a1 + ((90 - a1) * i) / 8) * Math.PI) / 180;
    return [HOUSE.cx + sign * r1 * Math.sin(a), cz + r1 * Math.cos(a)] as Vec2;
  });
  const inner: Vec2[] = Array.from({ length: 9 }, (_, i) => {
    const a = ((90 - ((90 - a0) * i) / 8) * Math.PI) / 180;
    return [HOUSE.cx + sign * r0 * Math.sin(a), cz + r0 * Math.cos(a)] as Vec2;
  });
  const band = [...outer, [HOUSE.cx + sign * r1, STAGE.front], [HOUSE.cx + sign * r0, STAGE.front], ...inner] as Vec2[];
  // Keep the outline clockwise seen from above either way round.
  return sign === 1 ? band : band.reverse();
}

const BLOCKED: BlockedArea[] = [
  { kind: 'furniture', outline: tierBand(-1) },
  { kind: 'furniture', outline: tierBand(1) },
  // The arms of tiers reach the wall: the top walkway runs only round the back.
  { kind: 'furniture', outline: rect(HX0, HOUSE.cz, HOUSE.cx - HOUSE.rTop, SF) },
  { kind: 'furniture', outline: rect(HOUSE.cx + HOUSE.rTop, HOUSE.cz, HX1, SF) },
  // Proscenium: the wall either side of the opening, and the stage's front edge either side of the steps.
  { kind: 'wall', outline: rect(SX0, SF + 0.05, HOUSE.cx - STAGE.opening, SF - 0.6) },
  { kind: 'wall', outline: rect(HOUSE.cx + STAGE.opening, SF + 0.05, SX1, SF - 0.6) },
  { kind: 'wall', outline: rect(HOUSE.cx - STAGE.opening, SF + 0.05, HOUSE.cx - STAGE_STAIRS.halfWidth, SF - 0.1) },
  { kind: 'wall', outline: rect(HOUSE.cx + STAGE_STAIRS.halfWidth, SF + 0.05, HOUSE.cx + STAGE.opening, SF - 0.1) },
  // Wing flats, thin boards standing out from each side wall.
  ...FLATS.z.flatMap((z) => [
    { kind: 'wall' as const, outline: rect(SX0, z + 0.08, HOUSE.cx - FLATS.inner, z - 0.08) },
    { kind: 'wall' as const, outline: rect(HOUSE.cx + FLATS.inner, z + 0.08, SX1, z - 0.08) },
    // The pole of wing lights behind each flat's onstage edge.
    { kind: 'furniture' as const, outline: rect(HOUSE.cx - FLATS.inner - 0.65, z - 0.05, HOUSE.cx - FLATS.inner - 0.25, z - 0.5) },
    { kind: 'furniture' as const, outline: rect(HOUSE.cx + FLATS.inner + 0.25, z - 0.05, HOUSE.cx + FLATS.inner + 0.65, z - 0.5) },
  ]),
  // The two leaves of the double door at the top of the corridor, as they stand swung open into the
  // house against their reveals (88°: theater/TheaterTheme.tsx DOOR.wide; they stand shut to a crack
  // until the visitor reaches them). Turned from the leaves in meta.json door.leaves.
  { kind: 'wall', outline: [[0.95, -5.599], [1.249, -6.767], [1.172, -6.787], [0.873, -5.619]] },
  { kind: 'wall', outline: [[-1.364, -6.275], [-0.984, -7.42], [-1.06, -7.445], [-1.44, -6.301]] },
  // The velvet curtains tied back either side of the corridor's lobby end, their hems on the floor.
  { kind: 'furniture', outline: rect(-CORRIDOR.halfWidth, -0.12, -0.95, -0.55) },
  { kind: 'furniture', outline: rect(0.95, -0.12, CORRIDOR.halfWidth, -0.55) },
];

/** First match wins: the slopes, then the flats; the stage is the default floor (0). */
const LEVELS: GroundLevel[] = [
  // The corridor climbs in the dark from the lobby's level to the top of the house.
  {
    outline: rect(-CORRIDOR.halfWidth, CORRIDOR.rampFrom, CORRIDOR.halfWidth, CORRIDOR.rampTo),
    y: 0,
    ramp: { from: [0, CORRIDOR.rampFrom], to: [0, CORRIDOR.rampTo], y1: FLOOR.top },
  },
  // The aisle steps down through the tiers.
  {
    outline: rect(HOUSE.cx - AISLE.halfWidth, HOUSE.cz + HOUSE.rTop, HOUSE.cx + AISLE.halfWidth, HOUSE.cz + HOUSE.rOrchestra),
    y: FLOOR.top,
    ramp: { from: [HOUSE.cx, HOUSE.cz + HOUSE.rTop], to: [HOUSE.cx, HOUSE.cz + HOUSE.rOrchestra], y1: FLOOR.orchestra },
  },
  // Steps up from the orchestra onto the stage.
  {
    outline: rect(HOUSE.cx - STAGE_STAIRS.halfWidth, STAGE_STAIRS.z0, HOUSE.cx + STAGE_STAIRS.halfWidth, STAGE_STAIRS.z1),
    y: FLOOR.orchestra,
    ramp: { from: [HOUSE.cx, STAGE_STAIRS.z0], to: [HOUSE.cx, STAGE_STAIRS.z1], y1: FLOOR.stage },
  },
  // The orchestra floor, between the arms of tiers.
  { outline: rect(HOUSE.cx - HOUSE.rOrchestra - 0.5, HOUSE.cz + HOUSE.rOrchestra, HOUSE.cx + HOUSE.rOrchestra + 0.5, SF), y: FLOOR.orchestra },
  // Everything else south of the proscenium is the top walkway and the corridor's upper end.
  { outline: rect(HX0 - 1, CORRIDOR.rampTo, HX1 + 1, SF), y: FLOOR.top },
];

export const theater: RoomDef = {
  id: 'theater',
  name: { zh: '第五室　光影劇場', en: 'Gallery V · Theatre of Light' },
  subtitle: { zh: '巴洛克的明與暗', en: 'Baroque Chiaroscuro' },
  theme: 'theater',
  polygon: THEATER_OUTLINE,
  wallHeight: 14,
  doorways: [{ wall: WALL.door, offset: 0, width: 2.6, height: 3.8 }],
  intro:
    '巴洛克的畫家把畫布當成舞台：四周沉進黑暗，只留一道光打在最要緊的那一刻。走上這座劇場的舞台，每一幅畫只用它自己的光照亮。',
  paintings: [
    // Bays between the wing flats, alternating sides; then the backdrop.
    { paintingId: 'calling-st-matthew', wall: WALL.stageWest, offset: -3.5, centerHeight: 2.2 },
    { paintingId: 'judith-maidservant', wall: WALL.stageEast, offset: 3.5 },
    { paintingId: 'penitent-magdalen', wall: WALL.stageWest, offset: 1.5 },
    { paintingId: 'las-meninas', wall: WALL.stageEast, offset: -1.5, centerHeight: 2.1 },
    { paintingId: 'night-watch', wall: WALL.back, offset: 0, centerHeight: 2.5, featured: true },
  ],
  blocked: BLOCKED,
  levels: LEVELS,
  frame: 'gilded',
};
