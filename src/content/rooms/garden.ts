import type { GroundLevel, RoomDef, Vec2 } from '../types';

/**
 * Gallery III — the garden of light (光之花園). No room: Monet's water
 * garden at Giverny, a pond whose far reaches dissolve into a warm haze.
 *
 * Through the door a short flight of steps goes down to a little harbour
 * (GARDEN.harbour), a boat waiting beyond an arch of roses, the way on lost
 * in mist. The boat carries the visitor straight on, up a reed-lined channel
 * into thick mist, and out of it onto the pond (GARDEN.ferry): there, ahead,
 * is the view of the 1899 painting, the green Japanese bridge seen side-on
 * across rafts of lilies, willows behind it. The boat comes alongside a small
 * jetty off the west shore where the painter's easel stands, ten metres back
 * from the bridge, so canvas and motif are seen together with the whole depth
 * of the pond between. The west shore runs on to the bridge's foot; the bridge
 * crosses east to the island, and from the island's east end the walk goes on
 * under the wisteria into noon among the lilies (GARDEN.noon).
 *
 * Local plan (metres, north is −z), doorway in the south edge at z = 16:
 *
 *              willows on the north bank
 *        willow     ╭──────── bridge (x −4.4 … 3.4) ───────╮ island ══ pergola ══ deck
 *      west ┃       ╰─────────────────────────────────────╯
 *      shore┃              lilies
 *           ┃   jetty+easel ═╗   ↑
 *           ┗━━━━━━━━━━━━━━━━┛ channel (mist)
 *                         ┌──┴──┐ harbour, arch, boat
 *                         └steps┘
 *                          door
 *
 * Everything shared with the Blender model (scripts/blender/garden.py, which
 * reads bake/input/garden.json written from here by scripts/garden-spec.ts)
 * lives in GARDEN, so the walkable plan and the boards always agree.
 */
export const GARDEN = {
  /** Height of the pond's surface; deck and lawn tops are at 0. */
  waterY: -0.32,
  /**
   * The whole garden lies this far below the lobby's floor (world y): the
   * terrace at the door is at the lobby's level, and steps go down from it to
   * the harbour, whose boards are at the garden's own 0.
   */
  floor: -0.6,
  /**
   * The harbour behind the door: a terrace at the lobby's level, steps down
   * (z0 … z1, `steps` treads), and the quay the boat waits at; the arch of
   * roses stands over the quay's water edge at z = `arch`.
   */
  harbour: {
    terrace: { x0: -1.8, x1: 1.8, z0: 15.2, z1: 16 },
    stairs: { x0: -1.8, x1: 1.8, z0: 13.8, z1: 15.2, steps: 4 },
    quay: { x0: -2.6, x1: 2.2, z0: 11.6, z1: 13.8 },
    arch: 11.95,
  },
  /** The channel from the harbour to the pond, between rising banks of reeds and shrubs. */
  channel: { x0: -1.9, x1: 1.9, z0: 1.0, z1: 11.6 },
  /**
   * The jetty off the west shore where the boat puts in, the painter's easel on
   * it; at its landward end an arch of roses like the harbour's, answering it,
   * the way on to the boat (its hoops at x = `arch`, spanning the jetty's width;
   * at the water end it would stand across the view of the bridge).
   */
  jetty: { x0: -4.0, x1: -1.6, z0: -3.0, z1: -0.6, arch: -3.7 },
  /** The Japanese bridge: spans x0 → x1 between zN and zS; its deck rises to `rise` at mid-span. */
  bridge: { x0: -4.4, x1: 3.4, zN: -12.0, zS: -10.2, rise: 0.68 },
  /** Banks of earth and grass (outlines, local), above the water; the walkable lawns lie inside them. */
  banks: {
    west: [
      [-3.4, -8.8],
      [-3.6, -10.1],
      [-3.8, -12.4],
      [-4.6, -14.6],
      [-6.4, -16.6],
      [-9.6, -16.0],
      [-11.6, -12.0],
      [-11.4, -7.6],
      [-10.6, -4.4],
      [-9.8, -1.2],
      [-7.4, 0.6],
      [-5.4, 1.3],
      [-4.0, 0.9],
      [-3.3, -0.6],
      [-3.3, -2.6],
      [-3.2, -4.6],
      [-3.0, -6.6],
    ] as Vec2[],
    /** Behind the bridge, a low bank holding two willows whose strands hang down just beyond it, as in the 1899 canvas. */
    north: [
      [-4.0, -15.4],
      [-1.6, -14.7],
      [1.2, -14.9],
      [2.8, -15.8],
      [3.0, -17.4],
      [0.8, -18.5],
      [-2.6, -18.3],
      [-4.6, -17.0],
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
   * Where Monet set up for the 1899 canvas: at the end of the jetty, ten metres
   * back from the bridge, looking north across the lilies at it side-on. The
   * canvas faces back toward `view` (where the visitor steps ashore), left of
   * the line to the bridge, so canvas and bridge are seen together with the
   * pond between. `centre` is its centre's height, `tilt` how far its top leans
   * back; `stool` and `basket` sit at (across, out) from its foot.
   */
  easel: { at: [-3.0, -2.3] as Vec2, view: [-2.35, -0.95] as Vec2, yaw: 0.448, tilt: 0.1, centre: 1.3, canvas: [0.737, 0.927] as Vec2, stool: [0.3, -0.5] as Vec2, basket: [0.55, -0.45] as Vec2 },
  /** Weeping willows: trunk foot (local x, z), height of the crown, its radius, lean toward the water (radians, yaw). */
  willows: [
    { at: [-8.9, -10.6] as Vec2, height: 7.4, radius: 3.4, lean: 0.1, toward: 1.45 },
    { at: [-7.2, -14.9] as Vec2, height: 6.6, radius: 3.1, lean: 0.1, toward: 2.35 },
    { at: [-9.0, -5.8] as Vec2, height: 7.8, radius: 3.5, lean: 0.08, toward: 1.9 },
  ],
  /** On the north bank, behind the bridge, leaning toward it (built as willows 5 and 6; 3 and 4 are noon's). */
  northWillows: [
    { at: [-1.4, -16.6] as Vec2, height: 7.6, radius: 3.6, lean: 0.12, toward: Math.PI },
    { at: [1.8, -16.9] as Vec2, height: 6.8, radius: 3.2, lean: 0.1, toward: -2.76 },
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
   * The way in is by boat. Down the steps, the visitor stands on the quay in a
   * light morning mist, the boat waiting beyond the arch, its bow to the
   * channel; the way on is lost in white. Through the arch they step aboard and
   * are carried straight on up the channel into thick mist, then out over the
   * pond while it thins (see Ferry.tsx): the far willows come first as masses of
   * colour, the water turns from grey to a clear blue-green, the lilies open one
   * by one, and the sun breaks through, the bridge ahead the whole while. The
   * boat comes alongside the jetty and the visitor steps out by the easel. The
   * same boat takes them back into the mist and to the harbour.
   */
  ferry: {
    /** The boat's centreline from the quay (first point) to the jetty (last), room-local. */
    route: [
      [0, 9.6],
      [0, 7.2],
      [-0.05, 4.6],
      [-0.3, 2.2],
      [-0.75, 0.2],
      [-1.0, -1.6],
    ] as Vec2[],
    /** Cruising speed, m/s. */
    speed: 1.1,
    /** How far along the route (0..1) the channel's thick mist lies, and where the pond's mist starts to lift. */
    mist: { thick: [0.06, 0.16] as Vec2, lift: 0.6 },
    /** Where the visitor steps onto the jetty, and which way they then face (canvas and bridge, the 1899 view). */
    ashore: { at: [-2.35, -0.95] as Vec2, yaw: 0.1 },
    /** Where the visitor steps back onto the quay, facing the steps. */
    landing: { at: [0, 12.7] as Vec2, yaw: Math.PI },
    /**
     * Walk into one of these (room-local boxes) to board: through the arch at the quay's edge, or at the jetty's end.
     * (The visitor's body keeps their centre 0.32 m from the water's edge: each box reaches past that.)
     */
    board: {
      landing: { x0: -1.0, x1: 1.0, z0: 11.6, z1: 12.15 },
      lawn: { x0: -2.15, x1: -1.6, z0: -2.8, z1: -0.8 },
    },
  },
} as const;

/** The bridge deck's height above the lawn at x (a parabolic arch). */
export function bridgeDeckY(x: number): number {
  const { x0, x1, rise } = GARDEN.bridge;
  const t = (2 * (x - x0)) / (x1 - x0) - 1;
  return x < x0 || x > x1 ? 0 : rise * (1 - t * t);
}

const { bridge: B } = GARDEN;

const { harbour: H, jetty: J } = GARDEN;

export const GARDEN_OUTLINE: readonly Vec2[] = [
  [H.terrace.x0, H.terrace.z1],
  [H.stairs.x0, H.quay.z1],
  [H.quay.x0, H.quay.z1],
  [H.quay.x0, H.quay.z0],
  // The channel (water: blocked below) runs to the jetty, the boat's way.
  [J.x1, H.quay.z0],
  [J.x1, J.z1],
  [J.x0, J.z1],
  // The west shore, up to the bridge's foot.
  [-4.5, -0.2],
  [-5.1, -1.6],
  [-5.3, -4.0],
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
  // Back down the west shore's water side to the jetty, and along it.
  [-4.0, -9.9],
  [-3.8, -8.8],
  [-3.8, -6.6],
  [-3.9, -4.0],
  [J.x0, J.z0],
  [0.8, J.z0],
  [0.8, H.quay.z0],
  [H.quay.x1, H.quay.z0],
  [H.quay.x1, H.quay.z1],
  [H.stairs.x1, H.quay.z1],
  [H.terrace.x1, H.terrace.z1],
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
    y: bridgeDeckY(xa) + GARDEN.floor,
    ramp: { from: [xa, zm] as Vec2, to: [xb, zm] as Vec2, y1: bridgeDeckY(xb) + GARDEN.floor },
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
    '印象派畫家把畫架搬到戶外，想畫的不是東西本身，而是落在東西上的光。門後的階梯下有一艘小船，會載你穿過晨霧，到莫內在吉維尼親手造的睡蓮池；沿著池岸走，光會從清晨一路走到黃昏。',
  // At its true size, on the painter's easel (wall 4 is only a stand-in the easel overrides).
  paintings: [
    {
      paintingId: 'bridge-water-lilies',
      wall: 4,
      offset: 0,
      centerHeight: GARDEN.easel.centre + GARDEN.floor,
      easel: { at: GARDEN.easel.at, yaw: GARDEN.easel.yaw, tilt: GARDEN.easel.tilt },
    },
    {
      paintingId: 'water-lilies-1906',
      wall: 17,
      offset: 0,
      centerHeight: GARDEN.noon.easel.centre + GARDEN.floor,
      easel: { at: GARDEN.noon.easel.at, yaw: GARDEN.noon.easel.yaw, tilt: GARDEN.noon.easel.tilt },
    },
  ],
  // The terrace at the lobby's level, the steps down, the bridge; everywhere else the garden's own ground, below the lobby.
  levels: [
    {
      outline: [
        [H.terrace.x0 - 0.5, H.terrace.z0],
        [H.terrace.x1 + 0.5, H.terrace.z0],
        [H.terrace.x1 + 0.5, H.terrace.z1 + 1],
        [H.terrace.x0 - 0.5, H.terrace.z1 + 1],
      ],
      y: 0,
    },
    {
      outline: [
        [H.stairs.x0 - 0.5, H.stairs.z0],
        [H.stairs.x1 + 0.5, H.stairs.z0],
        [H.stairs.x1 + 0.5, H.stairs.z1],
        [H.stairs.x0 - 0.5, H.stairs.z1],
      ],
      y: 0,
      ramp: { from: [0, H.stairs.z1], to: [0, H.stairs.z0], y1: GARDEN.floor },
    },
    ...BRIDGE_LEVELS,
    {
      outline: [
        [-40, -40],
        [80, -40],
        [80, H.stairs.z0],
        [-40, H.stairs.z0],
      ],
      y: GARDEN.floor,
    },
  ],
  // The channel is water: the boat (GARDEN.ferry) is the way between the harbour and the jetty.
  blocked: [
    {
      kind: 'pool',
      outline: [
        [J.x1 + 0.02, J.z0 + 0.02],
        [0.78, J.z0 + 0.02],
        [0.78, H.quay.z0 - 0.02],
        [J.x1 + 0.02, H.quay.z0 - 0.02],
      ],
    },
  ],
  frame: 'antiqueGilt',
};
