import type { GroundLevel, RoomDef, Vec2 } from '../types';

/**
 * Gallery III — the garden of light (光之花園). No room: Monet's water
 * garden at Giverny, spread out into a pond without shores, whose far
 * reaches dissolve into a warm haze. A walk of boards leads from the door
 * over the water to a grassy bank, the green Japanese bridge arches from
 * there to an island, and the first work floats at the island's edge, where
 * the real bridge stands beside its painting.
 *
 * Morning at the bridge, then noon among the lilies (GARDEN.noon); the boat
 * on the afternoon river and the windy hill at dusk follow.
 *
 * Local plan (metres, north is −z), doorway in the south edge at z = 0:
 *
 *        west bank            bridge (x 2.6 … 10.4)          island
 *     ┌──────────┐ ══════════════════════════════════ ┌──────────────┐
 *     │   lawn   │                                    │   painting ↖ │
 *     └──┐   ┌───┘                                    └──────────────┘
 *        │walk│
 *      ┌─┘    └─┐  landing
 *      └──door──┘
 *
 * Everything shared with the Blender model (scripts/blender/garden.py, which
 * reads bake/input/garden.json written from here by scripts/garden-spec.ts)
 * lives in GARDEN, so the walkable plan and the boards always agree.
 */
export const GARDEN = {
  /** Height of the pond's surface; deck and lawn tops are at 0. */
  waterY: -0.32,
  landing: { x0: -2.2, x1: 2.2, z0: -3, z1: 0 },
  walk: { x0: -0.9, x1: 0.9, z0: -7.9, z1: -3 },
  /** The Japanese bridge: spans x0 → x1 between zN and zS; its deck rises to `rise` at mid-span. */
  bridge: { x0: 2.6, x1: 10.4, zN: -10.0, zS: -8.2, rise: 0.68 },
  /** Banks of earth and grass (outlines, local), above the water; the walkable lawns lie inside them. */
  banks: {
    west: [
      [-1.4, -7.2],
      [1.4, -7.4],
      [2.9, -7.9],
      [3.1, -10.3],
      [1.0, -12.6],
      [-2.4, -15.4],
      [-7.5, -16.5],
      [-12, -13.5],
      [-11.5, -9.5],
      [-6.5, -7.8],
    ] as Vec2[],
    island: [
      [10.1, -7.9],
      [10.1, -10.3],
      [10.7, -12.9],
      [13.0, -14.2],
      [16.0, -13.6],
      [17.5, -10.6],
      [17.0, -7.0],
      [14.4, -5.4],
      [11.4, -6.0],
    ] as Vec2[],
  },
  /** The pond as a whole: an ellipse (centre, radii) whose shore rises in a ring of banks, willows and bamboo, closing the garden in. */
  pond: { cx: 5, cz: -8, rx: 19, rz: 15 },
  /** Weeping willows: trunk foot (local x, z), height of the crown, its radius, lean toward the water (radians, yaw). */
  /**
   * Where Monet might have set up: an easel on the island, just right of the
   * line from a visitor standing at `view` to the bridge, so canvas and bridge
   * are seen together. The canvas faces back toward `view`; `centre` is its
   * centre's height, `tilt` how far its top leans back.
   */
  easel: { at: [12.6, -10.53] as Vec2, view: [14.0, -10.0] as Vec2, yaw: 1.209, tilt: 0.1, centre: 1.3, canvas: [0.737, 0.927] as Vec2 },
  willows: [
    { at: [-3.6, -11.2] as Vec2, height: 7.2, radius: 4.2, lean: 0.12, toward: -0.4 },
    { at: [-6.4, -14.6] as Vec2, height: 6.2, radius: 3.2, lean: 0.1, toward: 1.2 },
    { at: [-9.5, -12.5] as Vec2, height: 8.0, radius: 4.6, lean: 0.06, toward: 0.8 },
  ],
  /**
   * Noon among the lilies. From the island's east end a boardwalk runs under a
   * pergola hung with wisteria (where the light turns from morning to noon), on
   * over open water to a low deck in the middle of a second, wider pond: lilies
   * in rafts all round it, the sky and its clouds lying in the water between
   * them, two willows on islets letting their strands down to the water. The
   * 1906 Water Lilies stands on an easel at the deck's far end, facing back.
   */
  noon: {
    /** The second pond (an ellipse, as `pond`); the two meet in a low neck the pergola crosses. */
    pond: { cx: 58, cz: -10, rx: 30, rz: 22 },
    /** The boardwalk from the island to the deck, its boards x0 … x1, z0 … z1 (y = 0). */
    walk: { x0: 16.4, x1: 36.1, z0: -10.3, z1: -8.7 },
    /** The pergola over the walk: iron hoops from x0 to x1, `width` across, hung with wisteria. */
    pergola: { x0: 18.4, x1: 27.4, width: 2.3, height: 2.55 },
    /** The deck in the middle of the lilies. */
    deck: { x0: 36, x1: 41.4, z0: -12.0, z1: -7.4 },
    /** Islets of bank, each holding a willow leaning out over the water toward the deck. */
    islets: [
      [
        [36.4, -17.6],
        [38.6, -16.5],
        [41.3, -17.1],
        [42.2, -19.0],
        [40.6, -20.8],
        [37.6, -20.6],
        [36.0, -19.2],
      ],
      [
        [42.6, -2.6],
        [44.8, -2.0],
        [46.4, -3.2],
        [45.9, -5.1],
        [43.8, -5.6],
        [42.2, -4.4],
      ],
    ] as Vec2[][],
    willows: [
      { at: [39.2, -18.8] as Vec2, height: 7.6, radius: 4.4, lean: 0.16, toward: 2.94 },
      { at: [44.4, -3.8] as Vec2, height: 6.6, radius: 3.6, lean: 0.14, toward: -0.42 },
    ],
    easel: { at: [40.3, -9.35] as Vec2, view: [38.05, -10.0] as Vec2, yaw: -1.85, tilt: 0.1, centre: 1.3, canvas: [0.941, 0.899] as Vec2 },
    /** Where the light has fully turned: local x at which morning starts to give way, and where noon is whole. */
    light: { from: 19.5, to: 28.5 },
  },
} as const;

/** The bridge deck's height above the lawn at x (a parabolic arch). */
export function bridgeDeckY(x: number): number {
  const { x0, x1, rise } = GARDEN.bridge;
  const t = (2 * (x - x0)) / (x1 - x0) - 1;
  return x < x0 || x > x1 ? 0 : rise * (1 - t * t);
}

const { bridge: B } = GARDEN;

export const GARDEN_OUTLINE: readonly Vec2[] = [
  [-2.2, 0],
  [-2.2, -3],
  [-0.9, -3],
  [-0.9, -7.6],
  [-1.6, -7.8],
  [-2.0, -9.4],
  [-1.2, -10.9],
  [0.6, -11.1],
  [B.x0, B.zN],
  [B.x1, B.zN],
  // Island: the painter's easel stands on it (GARDEN.easel), looking back at the bridge.
  [10.9, -11.7],
  [12.9, -13.1],
  [15.4, -12.8],
  [16.7, -10.5],
  // The boardwalk under the wisteria, on to the deck among the lilies (GARDEN.noon).
  [16.9, -10.15],
  [36.25, -10.15],
  [36.25, -11.8],
  [41.2, -11.8],
  [41.2, -7.6],
  [36.25, -7.6],
  [36.25, -8.85],
  [16.9, -8.85],
  [16.4, -7.5],
  [14.3, -6.2],
  [11.7, -6.6],
  [B.x1, B.zS],
  [B.x0, B.zS],
  [1.7, -7.6],
  [0.9, -7.6],
  [0.9, -3],
  [2.2, -3],
  [2.2, 0],
];

/** The arch as eight straight ramps (the deck in Blender follows the true curve; they differ by < 2 cm). */
const BRIDGE_LEVELS: GroundLevel[] = Array.from({ length: 8 }, (_, i) => {
  const xa = B.x0 + ((B.x1 - B.x0) * i) / 8;
  const xb = B.x0 + ((B.x1 - B.x0) * (i + 1)) / 8;
  const zm = (B.zN + B.zS) / 2;
  return {
    outline: [
      [xa, B.zS + 0.3],
      [xa, B.zN - 0.3],
      [xb, B.zN - 0.3],
      [xb, B.zS + 0.3],
    ] as Vec2[],
    y: bridgeDeckY(xa),
    ramp: { from: [xa, zm] as Vec2, to: [xb, zm] as Vec2, y1: bridgeDeckY(xb) },
  };
});

export const garden: RoomDef = {
  id: 'garden',
  name: { zh: '第三室　光之花園', en: 'Gallery III · The Garden of Light' },
  subtitle: { zh: '莫內的池塘・一日', en: "A Day at Monet's Pond" },
  theme: 'garden',
  polygon: GARDEN_OUTLINE,
  // No ceiling; high enough for the floating works.
  wallHeight: 6,
  doorways: [{ wall: GARDEN_OUTLINE.length - 1, offset: 0, width: 2.6, height: 3.8 }],
  intro:
    '印象派畫家把畫架搬到戶外，想畫的不是東西本身，而是落在東西上的光。門外是莫內在吉維尼親手造的睡蓮池，沿著棧道走，光會從清晨一路走到黃昏。',
  // At its true size, on the painter's easel (wall 10 is only a stand-in the easel overrides).
  paintings: [
    {
      paintingId: 'bridge-water-lilies',
      wall: 10,
      offset: 0,
      centerHeight: GARDEN.easel.centre,
      easel: { at: GARDEN.easel.at, yaw: GARDEN.easel.yaw, tilt: GARDEN.easel.tilt },
    },
    {
      paintingId: 'water-lilies-1906',
      wall: 14,
      offset: 0,
      centerHeight: GARDEN.noon.easel.centre,
      easel: { at: GARDEN.noon.easel.at, yaw: GARDEN.noon.easel.yaw, tilt: GARDEN.noon.easel.tilt },
    },
  ],
  levels: BRIDGE_LEVELS,
  frame: 'antiqueGilt',
};
