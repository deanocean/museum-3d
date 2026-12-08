import type { RoomDef, Vec2 } from '../types';

/**
 * Gallery VII — the sublime (崇高之境). No room at all: a ridge of bare rock
 * above a sea of cloud, open to the sky on every side. The path runs north
 * from the doorway to a summit, past two outcrops; each of the three works
 * floats at the brink of its own rock, and the sky turns to that painting's
 * weather as the visitor comes near it:
 *
 *  - west outcrop, Turner's *Fighting Temeraire*: a burning sunset;
 *  - east outcrop, Géricault's *Raft of the Medusa*, at true size: a storm;
 *  - the summit, Friedrich's *Wanderer*: the storm clears into a still morning.
 *
 * The outline is the walkable rock; the theme draws a rougher lip of rock
 * a little beyond it, so the edge one stops at never looks ruled.
 *
 * Local plan (metres, north is −z), the doorway in the south edge at z = 0:
 *
 *                 ┌──7──┐            summit z −29 … −36 (Wanderer, wall 7)
 *                 └┐   ┌┘
 *                  │   └──┐
 *                  │      12          east outcrop z −15 … −25 (Medusa, wall 12)
 *               ┌──┤   ┌──┘
 *               2  │   │              west outcrop z −9 … −15 (Temeraire, wall 2)
 *               └──┘   │
 *                ┌┘    └┐
 *                └─17───┘             arrival ledge, doorway in wall 17
 */
export const SUBLIME_OUTLINE: readonly Vec2[] = [
  [-3.5, 0],
  [-3.5, -9],
  [-7, -9],
  [-7, -15],
  [-2, -15],
  [-2, -29],
  [-4, -29],
  [-4, -36],
  [4, -36],
  [4, -29],
  [2, -29],
  [2, -25],
  [9, -25],
  [9, -15],
  [2, -15],
  [2, -7],
  [3.5, -7],
  [3.5, 0],
];

export const sublime: RoomDef = {
  id: 'sublime',
  name: { zh: '第七室　崇高之境', en: 'Gallery VII · The Sublime' },
  subtitle: { zh: '霧海之巔', en: 'Above the Sea of Fog' },
  theme: 'sublime',
  polygon: SUBLIME_OUTLINE,
  // No ceiling: only high enough to hold the Medusa at true size.
  wallHeight: 12,
  doorways: [{ wall: 17, offset: 0, width: 2.6, height: 3.8 }],
  intro:
    '浪漫主義的畫家相信，人站在巨大的自然面前，會感到一種又敬畏又著迷的心情，他們叫它「崇高」。門外是一道山脊，走向山頂的路上，天空會變成每一幅畫裡的天氣。',
  paintings: [
    { paintingId: 'fighting-temeraire', wall: 2, offset: 0, scale: 2.3, centerHeight: 1.85 },
    { paintingId: 'raft-of-medusa', wall: 12, offset: 0, featured: true, centerHeight: 3.0 },
    { paintingId: 'wanderer-fog', wall: 7, offset: 0, scale: 2.6, centerHeight: 1.95, featured: true },
  ],
  frame: 'gilded',
};
