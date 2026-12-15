import type { GroundLevel, RoomDef, Vec2 } from '../types';

/**
 * Gallery VII — the sublime (崇高之境). No room at all: a ridge of bare rock
 * above a sea of cloud, open to the sky on every side. From the doorway a
 * narrow crest climbs north to a summit, past two outcrops; each of the three
 * works floats at the brink of its own rock, and the sky turns to that
 * painting's weather as the visitor comes near it:
 *
 *  - west outcrop, Turner's *Fighting Temeraire*: a burning sunset;
 *  - east outcrop, Géricault's *Raft of the Medusa*, at true size: a storm;
 *  - the summit, Friedrich's *Wanderer*: the storm clears into a still morning,
 *    and the view beside the painting is the painting's own.
 *
 * The outline is the walkable rock; the theme draws a rougher lip of rock
 * a little beyond it, then the cliffs, so the edge one stops at never looks
 * ruled. Between the outcrops the crest is barely two metres wide.
 *
 * Local plan (metres, north is −z), the doorway in the south edge at z = 0:
 *
 *                ┌───9───┐            summit z −31.5 … −37.5, 4.2 m up (Wanderer, wall 9)
 *                └─┐   ┌─┘
 *                  │   │              the last climb
 *                  │   └────┐
 *                  │        14        east outcrop z −17.5 … −25.5, 1.8 m (Medusa, wall 14)
 *            ┌─────┤   ┌────┘
 *            4     │   │              west outcrop z −8.5 … −14.5, 0.9 m (Temeraire, wall 4)
 *            └─────┘   │
 *                ┌─┘   └─┐
 *                └──19───┘            arrival ledge, doorway in wall 19
 */
export const SUBLIME_OUTLINE: readonly Vec2[] = [
  [-2.6, 0],
  [-2.6, -4.5],
  [-1.2, -4.5],
  [-1.2, -8.5],
  [-6.5, -8.5],
  [-6.5, -14.5],
  [-1.1, -14.5],
  [-1.1, -31.5],
  [-3.2, -31.5],
  [-3.2, -37.5],
  [3.2, -37.5],
  [3.2, -31.5],
  [1.1, -31.5],
  [1.1, -25.5],
  [8.5, -25.5],
  [8.5, -17.5],
  [1.2, -17.5],
  [1.2, -4.5],
  [2.6, -4.5],
  [2.6, 0],
];

/**
 * The climb, north to south: [z where it starts, height there]; between two
 * stations the rock ramps evenly. Shared by the player's feet (levels) and
 * the rock the theme builds, so the two never part.
 */
export const SUBLIME_CLIMB: readonly (readonly [number, number])[] = [
  [0, 0],
  [-4.2, 0],
  [-8.2, 0.9],
  [-14.8, 0.9],
  [-17.8, 1.8],
  [-25.2, 1.8],
  [-31.2, 4.2],
  [-60, 4.2],
];

/** Height of the walk at plan depth z. */
export function climbAt(z: number): number {
  if (z >= SUBLIME_CLIMB[0][0]) return SUBLIME_CLIMB[0][1];
  for (let i = 1; i < SUBLIME_CLIMB.length; i++) {
    const [z1, y1] = SUBLIME_CLIMB[i];
    if (z >= z1) {
      const [z0, y0] = SUBLIME_CLIMB[i - 1];
      return y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);
    }
  }
  return SUBLIME_CLIMB[SUBLIME_CLIMB.length - 1][1];
}

/** One band across the whole ridge per station, flat or ramped. */
const LEVELS: GroundLevel[] = SUBLIME_CLIMB.slice(1).map(([z1, y1], i) => {
  const [z0, y0] = SUBLIME_CLIMB[i];
  const band: Vec2[] = [
    [-40, z0 + (i === 0 ? 20 : 0)],
    [-40, z1],
    [40, z1],
    [40, z0 + (i === 0 ? 20 : 0)],
  ];
  return y0 === y1 ? { outline: band, y: y0 } : { outline: band, y: y0, ramp: { from: [0, z0], to: [0, z1], y1 } };
});

export const sublime: RoomDef = {
  id: 'sublime',
  name: { zh: '第七室　崇高之境', en: 'Gallery VII · The Sublime' },
  subtitle: { zh: '霧海之巔', en: 'Above the Sea of Fog' },
  theme: 'sublime',
  polygon: SUBLIME_OUTLINE,
  // No ceiling: only high enough to hold the summit's work.
  wallHeight: 12,
  doorways: [{ wall: 19, offset: 0, width: 2.6, height: 3.8 }],
  intro:
    '浪漫主義的畫家相信，人站在巨大的自然面前，會感到一種又敬畏又著迷的心情，他們叫它「崇高」。門外是一道山脊，走向山頂的路上，天空會變成每一幅畫裡的天氣。',
  paintings: [
    { paintingId: 'fighting-temeraire', wall: 4, offset: 0, scale: 2.3, centerHeight: 0.9 + 1.85 },
    { paintingId: 'raft-of-medusa', wall: 14, offset: 0, featured: true, centerHeight: 1.8 + 3.0 },
    // Off to the left of the summit's edge, so the real view opens beside it: the painting and the place side by side.
    { paintingId: 'wanderer-fog', wall: 9, offset: -1.7, scale: 2.3, centerHeight: 4.2 + 1.8, featured: true },
  ],
  levels: LEVELS,
  frame: 'gilded',
};
