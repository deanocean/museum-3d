import type { GroundLevel, RoomDef, Vec2 } from '../types';

/**
 * Gallery III — the garden of light (光之花園). No room: Monet's water
 * garden at Giverny, a pond whose far reaches dissolve into a warm haze.
 *
 * A boat carries the visitor from the door, through the morning mist, to a
 * lawn on the south shore (GARDEN.ferry), and there, ahead, is the view of
 * the 1899 painting: the green Japanese bridge
 * seen side-on across a pond of lilies, willows behind it. The painter's easel
 * stands at the lawn's edge, its canvas turned to the visitor coming up the
 * boards, so canvas and bridge are seen together on the way in. The lawn runs
 * round the west shore to the bridge's foot; the bridge crosses east to the
 * island, and from the island's east end the walk goes on under the wisteria
 * into noon among the lilies (GARDEN.noon).
 *
 * Local plan (metres, north is −z), doorway in the south edge at z = 0:
 *
 *        willow     ╭──────── bridge (x −4.4 … 3.4) ───────╮ island ══ pergola ══ deck
 *      west ┃       ╰─────────────────────────────────────╯
 *      shore┃              lilies
 *           ┗━━━━ lawn ━━━━━━━━ easel
 *                     │walk│
 *                   ┌─┘    └─┐  landing
 *                   └──door──┘
 *
 * Everything shared with the Blender model (scripts/blender/garden.py, which
 * reads bake/input/garden.json written from here by scripts/garden-spec.ts)
 * lives in GARDEN, so the walkable plan and the boards always agree.
 */
export const GARDEN = {
  /** Height of the pond's surface; deck and lawn tops are at 0. */
  waterY: -0.32,
  landing: { x0: -2.2, x1: 2.2, z0: -2.4, z1: 0 },
  walk: { x0: -0.9, x1: 0.9, z0: -5.2, z1: -2.4 },
  /** The Japanese bridge: spans x0 → x1 between zN and zS; its deck rises to `rise` at mid-span. */
  bridge: { x0: -4.4, x1: 3.4, zN: -12.0, zS: -10.2, rise: 0.68 },
  /** Banks of earth and grass (outlines, local), above the water; the walkable lawns lie inside them. */
  banks: {
    west: [
      [1.2, -4.5],
      [2.8, -5.0],
      [3.1, -6.2],
      [2.2, -7.1],
      [-1.0, -7.4],
      [-2.6, -7.7],
      [-3.4, -8.8],
      [-3.6, -10.1],
      [-3.8, -12.4],
      [-4.6, -14.6],
      [-6.4, -16.6],
      [-9.6, -16.0],
      [-11.6, -12.0],
      [-11.4, -7.6],
      [-10.6, -4.4],
      [-4.6, -3.8],
      [-1.2, -4.4],
    ] as Vec2[],
    island: [
      [3.1, -9.9],
      [3.1, -12.3],
      [3.8, -13.9],
      [6.2, -14.8],
      [8.8, -14.0],
      [10.2, -12.2],
      [10.4, -10.4],
      [9.4, -8.6],
      [6.8, -7.9],
      [4.4, -8.5],
    ] as Vec2[],
  },
  /** The pond as a whole: an ellipse (centre, radii) whose shore rises in a ring of banks and willows, closing the garden in. */
  pond: { cx: -0.5, cz: -9, rx: 14.5, rz: 11.5 },
  /**
   * Where Monet set up for the 1899 canvas: at the south lawn's edge, looking
   * north across the lilies at the bridge side-on. The canvas faces back toward
   * `view` (the head of the boards), just right of the line to the bridge, so a
   * visitor walking in sees canvas and bridge together. `centre` is its
   * centre's height, `tilt` how far its top leans back.
   */
  easel: { at: [1.85, -6.45] as Vec2, view: [0.1, -4.2] as Vec2, yaw: -0.661, tilt: 0.1, centre: 1.3, canvas: [0.737, 0.927] as Vec2 },
  /** Weeping willows: trunk foot (local x, z), height of the crown, its radius, lean toward the water (radians, yaw). */
  willows: [
    { at: [-8.9, -10.6] as Vec2, height: 7.4, radius: 3.4, lean: 0.1, toward: 1.45 },
    { at: [-7.2, -14.9] as Vec2, height: 6.6, radius: 3.1, lean: 0.1, toward: 2.35 },
    { at: [-9.0, -5.8] as Vec2, height: 7.8, radius: 3.5, lean: 0.08, toward: 1.9 },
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
    pond: { cx: 37, cz: -11, rx: 22, rz: 16 },
    /** The boardwalk from the island to the deck, its boards x0 … x1, z0 … z1 (y = 0). */
    walk: { x0: 9.9, x1: 21.3, z0: -11.9, z1: -10.3 },
    /** The pergola over the walk: iron hoops from x0 to x1, `width` across, hung with wisteria. */
    pergola: { x0: 11.4, x1: 17.4, width: 2.3, height: 2.55 },
    /** The deck in the middle of the lilies. */
    deck: { x0: 21.2, x1: 26.6, z0: -13.4, z1: -8.8 },
    /** Islets of bank, each holding a willow leaning out over the water toward the deck. */
    islets: [
      [
        [21.6, -19.0],
        [23.8, -17.9],
        [26.5, -18.5],
        [27.4, -20.4],
        [25.8, -22.2],
        [22.8, -22.0],
        [21.2, -20.6],
      ],
      [
        [27.8, -4.0],
        [30.0, -3.4],
        [31.6, -4.6],
        [31.1, -6.5],
        [29.0, -7.0],
        [27.4, -5.8],
      ],
    ] as Vec2[][],
    willows: [
      { at: [24.4, -20.2] as Vec2, height: 7.6, radius: 4.0, lean: 0.16, toward: 2.94 },
      { at: [29.6, -5.2] as Vec2, height: 6.6, radius: 3.4, lean: 0.14, toward: -0.42 },
    ],
    easel: { at: [25.5, -10.75] as Vec2, view: [23.25, -11.4] as Vec2, yaw: -1.85, tilt: 0.1, centre: 1.3, canvas: [0.941, 0.899] as Vec2 },
    /** Where the light has fully turned: local x at which morning starts to give way, and where noon is whole. */
    light: { from: 11.8, to: 17.8 },
  },
  /**
   * The way in is by boat. Through the door the visitor stands on the landing
   * in a thick morning mist, a small double-ended rowing boat waiting off its
   * east end. Stepping into it, they are carried east down a reed-lined lane
   * of water, round the south-east of the pond and back west along the lawn,
   * while the mist thins (see ferry.ts): the far willows come first as masses
   * of colour, the water turns from grey to a clear blue-green, the lilies
   * open one by one, and the sun breaks through. The boat comes alongside the
   * south lawn and the visitor steps out where the boards used to arrive, the
   * easel and the bridge before them. The same boat takes them back into the
   * mist and to the door. The old walk from the landing to the lawn is gone.
   */
  ferry: {
    /** The boat's centreline from the landing (first point) to the lawn (last), room-local. */
    route: [
      [4.2, -1.2],
      [6.2, -1.25],
      [8.0, -1.9],
      [9.1, -3.5],
      [8.7, -5.3],
      [7.0, -6.3],
      [5.4, -5.9],
      [4.1, -4.6],
      [2.6, -3.85],
      [0.6, -3.75],
    ] as Vec2[],
    /** Cruising speed, m/s. */
    speed: 1.35,
    /** Where the visitor steps ashore on the lawn, and which way they then face (the 1899 view). */
    ashore: { at: [0.1, -5.1] as Vec2, yaw: -0.38 },
    /** Where the visitor steps back onto the landing, facing the door. */
    landing: { at: [1.2, -1.2] as Vec2, yaw: Math.PI },
    /** Walk into one of these (room-local boxes) to board: off the landing's east end, or at the lawn's edge beside the boat. */
    board: {
      landing: { x0: 1.5, x1: 2.4, z0: -2.3, z1: -0.1 },
      lawn: { x0: -1.4, x1: 2.4, z0: -4.9, z1: -4.3 },
    },
    /** Reed clumps either side of the first stretch, so the boat leaves down a narrow lane (x0 … x1, the two banks' z). */
    lane: { x0: 4.6, x1: 8.4, north: -2.75, south: 0.25 },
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
  [-2.2, -2.4],
  [-0.9, -2.4],
  [-0.9, -4.6],
  // The south lawn, then the west shore up to the bridge's foot.
  [-2.6, -4.7],
  [-4.6, -5.2],
  [-5.4, -6.6],
  [-5.5, -9.0],
  [-5.2, -10.6],
  [-5.0, -11.6],
  [B.x0, B.zN],
  [B.x1, B.zN],
  // Across the island, a lawn path between its plantings.
  [4.2, -12.4],
  [6.4, -12.5],
  [8.6, -12.3],
  // The boardwalk under the wisteria, on to the deck among the lilies (GARDEN.noon).
  [9.8, -11.75],
  [21.35, -11.75],
  [21.35, -13.2],
  [26.4, -13.2],
  [26.4, -9.0],
  [21.35, -9.0],
  [21.35, -10.45],
  [9.8, -10.45],
  [9.0, -9.9],
  [6.8, -9.7],
  [4.4, -9.9],
  [B.x1, B.zS],
  [B.x0, B.zS],
  // Back down the west shore's water side to the lawn, where the painter's easel stands.
  [-4.0, -9.9],
  [-3.8, -8.8],
  [-3.0, -7.6],
  [-2.2, -6.9],
  [2.0, -6.9],
  [2.5, -6.0],
  [2.0, -5.0],
  [0.9, -4.6],
  [0.9, -2.4],
  [2.2, -2.4],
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
    '印象派畫家把畫架搬到戶外，想畫的不是東西本身，而是落在東西上的光。門外有一艘小船，會載你穿過晨霧，到莫內在吉維尼親手造的睡蓮池；沿著池岸走，光會從清晨一路走到黃昏。',
  // At its true size, on the painter's easel (wall 4 is only a stand-in the easel overrides).
  paintings: [
    {
      paintingId: 'bridge-water-lilies',
      wall: 4,
      offset: 0,
      centerHeight: GARDEN.easel.centre,
      easel: { at: GARDEN.easel.at, yaw: GARDEN.easel.yaw, tilt: GARDEN.easel.tilt },
    },
    {
      paintingId: 'water-lilies-1906',
      wall: 17,
      offset: 0,
      centerHeight: GARDEN.noon.easel.centre,
      easel: { at: GARDEN.noon.easel.at, yaw: GARDEN.noon.easel.yaw, tilt: GARDEN.noon.easel.tilt },
    },
  ],
  levels: BRIDGE_LEVELS,
  // The old walk from the landing to the lawn is water now: the boat (GARDEN.ferry) is the way across.
  blocked: [
    {
      kind: 'pool',
      outline: [
        [-1.0, -2.42],
        [1.0, -2.42],
        [1.0, -4.45],
        [-1.0, -4.45],
      ],
    },
  ],
  frame: 'antiqueGilt',
};
