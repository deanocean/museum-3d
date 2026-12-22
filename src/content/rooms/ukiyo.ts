import type { GroundLevel, RoomDef, Vec2 } from '../types';

/**
 * Gallery II — the floating world (浮世之海). No room: a wooden boardwalk
 * looping over a sea painted in Prussian blue, from one woodblock print to
 * the next, with Mount Fuji always on the northern horizon. Each print hangs
 * as a scroll at the very spot whose view it shows, and the sky turns to
 * that print's hour and weather as the visitor comes near it:
 *
 *  - A, the landing: Hokusai's *Red Fuji* — a clear dawn, the mountain red;
 *  - W, the wave pier: Hokusai's *Great Wave* — great rollers breaking out
 *    on the open sea, dying down as they come in to the walk;
 *  - P, the plum island: Hiroshige's *Plum Park in Kameido* — the
 *    reclining-dragon plum, a red sky over white blossom;
 *  - B, the great bridge: Hiroshige's *Sudden Shower* — an arched bridge one
 *    climbs, black cloud and slanting rain, small pine islands across the water.
 *
 * One reaches it from the lobby through a gatehouse hung with layer after
 * layer of dyed cloth (the theme's passage), and walks the loop clockwise
 * A → W → P → B → A, back out through the same cloth.
 *
 * Local plan (metres, north is −z), the doorway in the south edge at z = 0:
 *
 *        ┌────────────10────────────┐        z −46  plum island (P)
 *        │        plum island       │
 *        └─┐  ┌───────────────┐  ┌──┘        z −34
 *          │  │               │  │
 *     ┌────┘  │               │  └┐          z −17 … −23  bridge bay (B)
 *     │  W    │    lagoon     │  ┌┘
 *     └────┐  │               │  │           z −17 … −25  wave pier (W)
 *          │  └───────────────┘  │           z −7
 *          └─────┐    A     ┌────┘           z −4 … −7  boardwalk to the landing
 *                │ landing  │
 *                └────17────┘                z 0, the gatehouse door
 */
export const UKIYO_OUTLINE: readonly Vec2[] = [
  [-5.5, 0],
  [-5.5, -4],
  [-12, -4],
  [-12, -17],
  [-18, -17],
  [-18, -25],
  [-12, -25],
  [-12, -34],
  [-14, -34],
  [-14, -46],
  [9, -46],
  [9, -34],
  [5.5, -34],
  [5.5, -23],
  [7.5, -23],
  [7.5, -17],
  [5.5, -17],
  [5.5, 0],
];

/** The water inside the loop: a rectangle, [x0, z0, x1, z1]. */
export const LAGOON = [-9.4, -34, 2.5, -7] as const;

/** Where the decks stand, [x0, z0, x1, z1], each drawn as one slab (the theme reads these). */
export const DECKS = {
  landing: [-5.5, -7, 5.5, 0],
  walkWest: [-12, -7, -5.5, -4],
  boardwalk: [-12, -34, -9.4, -7],
  wavePier: [-18, -25, -12, -17],
  island: [-14, -46, 9, -34],
  bridge: [2.5, -34, 5.5, -7],
  bridgeBay: [5.5, -23, 7.5, -17],
} as const;

/**
 * The great bridge arches over the water: its deck's height at local z (0 at both ends, BRIDGE_RISE in
 * the middle). The bay stands out from it at the same height. scripts/blender/ukiyo.py repeats this.
 */
export const BRIDGE_RISE = 1.7;
export function bridgeY(z: number): number {
  const [, z0, , z1] = DECKS.bridge;
  const u = (2 * z - z0 - z1) / (z1 - z0);
  return Math.abs(u) >= 1 ? 0 : (BRIDGE_RISE * (1 + Math.cos(Math.PI * u))) / 2;
}

/** The arch as straight ramps (they differ from the true curve by under 2 cm). */
const BRIDGE_LEVELS: GroundLevel[] = Array.from({ length: 12 }, (_, i) => {
  const [x0, z0, , z1] = DECKS.bridge;
  const x1 = DECKS.bridgeBay[2];
  const za = z0 + ((z1 - z0) * i) / 12;
  const zb = z0 + ((z1 - z0) * (i + 1)) / 12;
  return {
    outline: [
      [x0 - 0.3, za],
      [x0 - 0.3, zb],
      [x1 + 0.3, zb],
      [x1 + 0.3, za],
    ] as Vec2[],
    y: bridgeY(za),
    ramp: { from: [x0, za] as Vec2, to: [x0, zb] as Vec2, y1: bridgeY(zb) },
  };
});

/** How the floating world looks from a station (blended between stations as the visitor walks). */
export interface StationLook {
  /** Sky, a woodblock bokashi: overhead, the middle band, at the horizon. */
  sky: [string, string, string];
  /** Mackerel clouds (Red Fuji), 0..1. */
  clouds: number;
  /** Mount Fuji: its size on the horizon (1 = the Red Fuji view, peak about 17° up) and how red it burns (0 = blue-grey). */
  fuji: { scale: number; red: number };
  /** The open sea, near the walk and out at the horizon. */
  sea: [string, string];
  /** Evening mist: the far world's ink lines are lost in it, 0..1. */
  mist?: number;
  /** The sudden shower: rain, black cloud, everything far gone to shadow, 0..1. */
  storm: number;
}

/** The four stations: where to stand, how the world looks there, the print hung there. */
export interface Station {
  id: 'A' | 'W' | 'P' | 'B';
  name: string;
  at: Vec2;
  /** The ground whose sky is this station's, [x0, z0, x1, z1]; between two grounds the skies blend. */
  ground: readonly [number, number, number, number];
  look: StationLook;
  /** The print hung here. */
  paintingId: string;
}

export const STATIONS: readonly Station[] = [
  {
    id: 'A',
    name: '站 A　渡口・赤富士（黎明）',
    at: [0, -2.5],
    ground: [-5.5, -5, 5.5, 0],
    look: { sky: ['#1a4a8a', '#4f8fc2', '#e3ebe1'], clouds: 1, fuji: { scale: 1, red: 1 }, sea: ['#2c62a0', '#0f2f63'], storm: 0 },
    paintingId: 'red-fuji',
  },
  {
    id: 'W',
    name: '站 W　浪之棧橋・神奈川沖浪裏（陰天的早晨）',
    at: [-15, -20.5],
    ground: [-18, -25, -9.4, -15],
    look: { sky: ['#8c9fb2', '#c9cfcc', '#eee4cc'], clouds: 0, fuji: { scale: 1, red: 0 }, sea: ['#255893', '#0d2b5c'], storm: 0 },
    paintingId: 'great-wave',
  },
  {
    id: 'P',
    name: '站 P　梅之島・龜戶梅屋舖（早春黃昏）',
    at: [-10.2, -35.6],
    ground: [-14, -46, 9, -34.5],
    look: { sky: ['#3f5873', '#e9a98b', '#f3ead4'], clouds: 0, fuji: { scale: 1, red: 0.15 }, sea: ['#3a6a9c', '#27497c'], mist: 1, storm: 0 },
    paintingId: 'plum-kameido',
  },
  {
    id: 'B',
    name: '站 B　大橋・大橋安宅驟雨（夏日驟雨）',
    at: [4, -20],
    ground: [2.5, -26, 7.5, -14],
    look: { sky: ['#1b1d23', '#46627a', '#6d8b95'], clouds: 0, fuji: { scale: 1, red: 0 }, sea: ['#2b6486', '#86b9aa'], storm: 1 },
    paintingId: 'sudden-shower',
  },
];

/** Prints are small (about 25 × 37 cm): hung at 3.5× as scrolls on their stands. */
const PRINT_SCALE = 3.5;

/** Where each scroll stand stands (ScrollMount faces +z local, turned by yaw). */
const STANDS: Record<'red-fuji' | 'great-wave' | 'plum-kameido' | 'sudden-shower', { at: Vec2; yaw: number; tilt: number }> = {
  // On the landing's north edge, the sea and the real Fuji behind it; clear of the way west.
  'red-fuji': { at: [-2.3, -6.45], yaw: 0, tilt: 0 },
  // Ahead and a little to the left of whoever comes up the boardwalk, turned to face them.
  'great-wave': { at: [-13.4, -23.9], yaw: 0.3, tilt: 0 },
  'plum-kameido': { at: [-11.0, -40.3], yaw: 0.17, tilt: 0 },
  // At the north end of the bay, side on to the landing (so it never stands in front of Fuji from there);
  // the bay's south half is left open to the water and the islands.
  'sudden-shower': { at: [7.0, -21.75], yaw: -Math.PI / 2, tilt: 0 },
};

/** A stand's footprint on the deck (its two posts on their splayed feet), so no one walks through it. */
function standFootprint({ at, yaw }: { at: Vec2; yaw: number }, halfWidth: number): Vec2[] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const corner = (lx: number, lz: number): Vec2 => [at[0] + lx * c + lz * s, at[1] - lx * s + lz * c];
  return [corner(-halfWidth, -0.5), corner(-halfWidth, 0.3), corner(halfWidth, 0.3), corner(halfWidth, -0.5)];
}

export const ukiyo: RoomDef = {
  id: 'ukiyo',
  name: { zh: '第二室　浮世之海', en: 'Gallery II · The Floating World' },
  subtitle: { zh: '版畫裡的旅程', en: 'A Journey through the Prints' },
  theme: 'ukiyo',
  polygon: UKIYO_OUTLINE,
  // No ceiling; only high enough for the tallest scroll stand.
  wallHeight: 6,
  doorways: [{ wall: 17, offset: 0, width: 4.4, height: 5.6 }],
  // The gatehouse of hanging cloth: wider and taller than the lobby's door.
  approach: { width: 4.4, height: 5.6 },
  intro:
    '浮世繪是江戶時代的木版畫，畫的是當下的世界：名勝、四季、天氣與旅途。穿過布簾就是畫裡的海，沿著木棧道走一圈，每一幅版畫都掛在它畫的那個地方。',
  paintings: [
    { paintingId: 'red-fuji', wall: 0, offset: 0, scale: PRINT_SCALE, easel: STANDS['red-fuji'] },
    { paintingId: 'great-wave', wall: 0, offset: 0, scale: PRINT_SCALE, featured: true, easel: STANDS['great-wave'] },
    { paintingId: 'plum-kameido', wall: 0, offset: 0, scale: PRINT_SCALE, centerHeight: 1.7, easel: STANDS['plum-kameido'] },
    { paintingId: 'sudden-shower', wall: 0, offset: 0, scale: PRINT_SCALE, centerHeight: 1.65 + bridgeY(STANDS['sudden-shower'].at[1]), easel: STANDS['sudden-shower'] },
  ],
  levels: BRIDGE_LEVELS,
  blocked: [
    // The scroll stands (landscape prints are wider).
    { kind: 'furniture', outline: standFootprint(STANDS['red-fuji'], 1.15) },
    { kind: 'furniture', outline: standFootprint(STANDS['great-wave'], 1.15) },
    { kind: 'furniture', outline: standFootprint(STANDS['plum-kameido'], 0.9) },
    { kind: 'furniture', outline: standFootprint(STANDS['sudden-shower'], 0.9) },
    {
      kind: 'pool',
      outline: [
        [LAGOON[0], LAGOON[3]],
        [LAGOON[0], LAGOON[1]],
        [LAGOON[2], LAGOON[1]],
        [LAGOON[2], LAGOON[3]],
      ],
    },
    // On the landing: the two stone lanterns, the basin, the old pine (themes/ukiyo/Landing.tsx places these).
    ...([
      [-4.95, -6.55, 0.35],
      [4.7, -6.2, 0.35],
      [4.25, -1.9, 0.4],
      [-5.05, -1.2, 0.25],
    ] as const).map(([x, z, r]) => ({ kind: 'furniture' as const, outline: [[x - r, z - r], [x - r, z + r], [x + r, z + r], [x + r, z - r]] as Vec2[] })),
    // An oiled-paper umbrella left open on the bridge's bay.
    { kind: 'furniture', outline: [[6.35, -18.35], [6.35, -17.0], [7.5, -17.0], [7.5, -18.35]] },
    // The plum island (scripts/blender/ukiyo.py places these; keep the two in step).
    // The teahouse and its bench.
    { kind: 'furniture', outline: [[3.9, -45.6], [3.9, -41.4], [7.6, -41.4], [7.6, -45.6]] },
    // The old plum crawling along the ground on its props, from its root to the arch's north flank.
    { kind: 'furniture', outline: [[-0.4, -44.3], [-0.4, -42.9], [-2.8, -41.9], [-5.4, -41.0], [-6.8, -39.8], [-7.7, -40.2], [-6.5, -41.9], [-3.0, -43.3], [-1.2, -44.4]] },
    // Where it sets down again south of the path, and the props there.
    { kind: 'furniture', outline: [[-7.3, -37.3], [-6.2, -37.3], [-5.7, -35.0], [-6.8, -35.0]] },
    // Behind the bamboo fences: the blossom-viewers' side.
    { kind: 'furniture', outline: [[-1.9, -46], [-1.9, -43.25], [3.95, -43.25], [3.95, -46]] },
    { kind: 'furniture', outline: [[-14, -46], [-14, -41.05], [-9.6, -41.05], [-9.6, -46]] },
    // The rows of blossoming trees closing the island's west, north and east edges.
    { kind: 'furniture', outline: [[-14.2, -46.2], [-14.2, -36.6], [-12.8, -36.6], [-12.8, -46.2]] },
    { kind: 'furniture', outline: [[-14.2, -46.2], [-14.2, -44.8], [9.2, -44.8], [9.2, -46.2]] },
    { kind: 'furniture', outline: [[7.8, -46.2], [7.8, -35.6], [9.2, -35.6], [9.2, -46.2]] },
    // The grove's trunks.
    ...([
      [-3.6, -35.6],
      [0.2, -36.1],
      [7.3, -37.2],
      [-6.8, -44.6],
      [-3.2, -45.0],
      [6.4, -41.0],
    ] as const).map(([x, z]) => ({ kind: 'furniture' as const, outline: [[x - 0.3, z - 0.3], [x - 0.3, z + 0.3], [x + 0.3, z + 0.3], [x + 0.3, z - 0.3]] as Vec2[] })),
  ],
  frame: 'blackLacquer',
};
