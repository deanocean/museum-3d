import type { RoomDef, Vec2 } from '../types';

/**
 * Gallery VI — the hall of forms (具象之間). The front room (voorhuis) of a
 * house in Delft, about 1660: black-and-white marble, white plaster, light
 * from high windows on the street side. Three of its walls hold an ebony
 * picture frame as large as a door; each frame is the edge of a painting,
 * and the painting's room lies behind it, rebuilt in three dimensions:
 *
 *  - west, the kitchen of Vermeer's *Milkmaid* (built);
 *  - north, de Hooch's courtyard (curtained for now);
 *  - east, Vermeer's *Little Street*, down a stair onto the street (built).
 *
 * Each original hangs beside its frame at true size, and a brass footprint
 * in the floor marks where the painter stood.
 *
 * Local plan (metres, north is −z): the hall is x −4…4, z 1…9; the kitchen
 * is x −6.8…−4.2, z 3…6.4, through a shared wall at x −4.2…−4. Walls, clockwise:
 *   0 N hall (courtyard frame)   1 E hall (street frame)   2 S hall (gate)
 *   3 W hall south of the kitchen (Milkmaid original)
 *   4 S kitchen (window)   5 W kitchen (back wall)   6 N kitchen   7 W hall north of the kitchen
 */

/** The kitchen's picture-frame door in the shared wall at x = −4.2…−4 (z range, height). */
/** The front door (wall 2, centred) and the leaded transom over it, room-local metres. */
export const FRONT_DOOR_SIZE = { width: 1.3, height: 2.6, transom: { bottom: 2.75, top: 3.25 } } as const;

/**
 * De Hooch's courtyard (NG835) behind the north frame, room-local metres.
 * Placed so that, seen from the painter's footprint through the frame, its
 * parts fall where they lie in the painting: the frame is the picture plane.
 *  - the frame: 2.8 × 3.35 on wall 0 (x −1.4…1.4, z = 1), the eye 3.1 m back;
 *  - the arched house front at z −0.86, x −3.6…−0.26, its archway x −1.68…−0.58
 *    and a passage through it to a bright garden beyond z −5.4;
 *  - on the right the shed, two steps up, its roof edge at 2.9, its back at z −2.9;
 *  - a crate against the garden wall, which runs back along x 1.9.
 */
export const COURTYARD = {
  frame: { width: 2.8, height: 3.35 },
  /** Outer face of the hall's north wall. */
  houseZ: 0.85,
  front: { z: -0.86, x0: -3.6, x1: -0.26, height: 6.2 },
  arch: { x0: -1.68, x1: -0.58, spring: 2.67 },
  passageEnd: -5.4,
  garden: { z: -8.2, x0: -3.2, x1: 1.2 },
  shed: { x1: 1.15, back: -2.9, floor: 0.3, roof: 2.9, stepsZ: -0.6 },
  wallX: 1.9,
  crate: { x0: 0.95, x1: 1.85, z0: -1.9, z1: -1.2, height: 0.9 },
  bucket: { at: [1.05, 0.18] as Vec2 },
  bed: { x0: 1.4, x1: 1.9, z0: -0.7, z1: 0.85 },
} as const;

/**
 * Vermeer's *Little Street* behind the east frame, room-local metres. Vermeer
 * painted it from an upper window across the way, his eye about 4.7 m over
 * the cobbles; so the hall stands that high over the street, and the frame
 * opens onto a stone landing (a Dutch *bordes*) with a stair down along the
 * house front. From the footprint the house opposite falls exactly where it
 * lies in the painting (see the theme's `paintingToFacade`):
 *  - the frame: 2.3 × 2.85 on wall 1 (x = 4, z 3.85…6.15), the eye 2.9 m back;
 *  - the house fronts across the street at x 13.1, the cobbles at y −3.05.
 */
export const STREET = {
  frame: { width: 2.3, height: 2.85 },
  /** Outer face of the hall's east wall. */
  houseX: 4.15,
  eye: [1.1, 5] as Vec2,
  facadeX: 13.1,
  groundY: -3.05,
  landing: { x1: 5.3, z0: 3.7, z1: 6.6 },
  /** The stair runs down from the landing toward +z. */
  stairEnd: 12,
  /** How far along the street one may walk, and how close to the house fronts. */
  walk: { z0: -4, z1: 15, x1: 12.55 },
  /**
   * A canal between the two rows of houses, as on Delft's streets: the stair
   * comes down to a strip of quay, a footbridge crosses to the street. All of
   * it lies under the frame's lower edge, out of the picture.
   */
  canal: { x0: 5.3, x1: 8.7, water: -0.5 },
  quay: { z1: 15 },
  bridge: { z0: 13.2, z1: 15 },
} as const;

export const KITCHEN_DOOR = { z0: 4.0, z1: 5.8, height: 2.0 } as const;

/** Where each painter stood, local [x, z], and which way they looked (yaw, 0 = −z). */
export const FOOTPRINTS = {
  milkmaid: { at: [-2.3, 4.9] as Vec2, yaw: Math.PI / 2 },
  'delft-courtyard': { at: [0, 4.1] as Vec2, yaw: 0 },
  'little-street': { at: [1.1, 5] as Vec2, yaw: -Math.PI / 2 },
} as const;

/** The kitchen table: centre, size and turn, shared by the theme (draws it) and the plan (walks round it). */
export const KITCHEN_TABLE = { center: [-4.95, 5.72] as Vec2, width: 1.1, depth: 0.72, height: 0.74, yaw: 0.3 } as const;

/** The carpet-covered table against the hall's north wall, left of the courtyard frame. */
export const HALL_TABLE = { center: [-2.65, 1.52] as Vec2, width: 1.4, depth: 0.75, height: 0.76, yaw: 0 } as const;

/** The small table under the hall's west street window (wall 2, x −2.7), with a jug, a plate and a letter. */
export const WINDOW_TABLE = { center: [-2.7, 8.6] as Vec2, width: 0.95, depth: 0.55, height: 0.74 } as const;
/** The virginal against the north wall, under the courtyard original, right of the frame. */
export const HALL_VIRGINAL = { center: [2.55, 1.3] as Vec2, length: 1.6, depth: 0.5, height: 0.92 } as const;

/** The rest of the furnishings (see src/scene/themes/delft/Decor.tsx), local plan positions. */
export const DECOR = {
  /** Oak cupboard against the east wall, north of the street frame. */
  kast: { at: [3.7, 2.2] as Vec2, width: 1.5, depth: 0.6, height: 2.35 },
  /** Wall map over a bench on the west wall, south of the Milkmaid original. */
  map: { at: [-4, 8.25] as Vec2, y: 2.05, w: 1.3, h: 0.95 },
  bench: { at: [-3.8, 8.25] as Vec2, length: 1.4 },
  mirror: { at: [-4, 1.5] as Vec2, y: 1.7 },
  /** Peg rail with a hat and a cloak, beside the mirror. */
  pegs: { at: [-4, 2.45] as Vec2, y: 1.75 },
  slippers: { at: [-3.35, 6.55] as Vec2 },
  plates: { at: [-5.7, 3] as Vec2, y: 1.75 },
  pail: { at: [-4.75, 3.35] as Vec2 },
} as const;

function rotatedRect(c: Vec2, w: number, d: number, yaw: number, pad: number): Vec2[] {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const hw = w / 2 + pad;
  const hd = d / 2 + pad;
  return ([
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ] as Vec2[]).map(([x, z]) => [c[0] + x * cos + z * sin, c[1] - x * sin + z * cos] as Vec2);
}

const wallPiece = (z0: number, z1: number): Vec2[] => [
  [-4.2, z0],
  [-4.0, z0],
  [-4.0, z1],
  [-4.2, z1],
];

export const figurative: RoomDef = {
  id: 'figurative',
  name: { zh: '第六室　具象之間', en: 'Gallery VI · Hall of Forms' },
  subtitle: { zh: '台夫特的一間屋子', en: 'A House in Delft' },
  theme: 'figurative',
  polygon: [
    [-4, 1],
    [4, 1],
    [4, 9],
    [-4, 9],
    [-4, 6.4],
    [-6.8, 6.4],
    [-6.8, 3],
    [-4, 3],
  ],
  wallHeight: 4.2,
  // The front door: a Dutch house door under a leaded transom, reached from the lobby down a side passage (gang)
  // as wide and tall as the lobby's doorway.
  doorways: [{ wall: 2, offset: 0, width: FRONT_DOOR_SIZE.width, height: FRONT_DOOR_SIZE.height }],
  approach: { width: 2.6, height: 3.8 },
  intro:
    '1660 年前後，台夫特一戶人家的前廳。三面牆上各有一個畫框，大得像門：框是畫的邊，框後就是畫裡的房間。原畫掛在旁邊，地上的銅腳印是畫家當年站的地方。',
  paintings: [
    { paintingId: 'milkmaid', wall: 3, offset: 0.75, centerHeight: 1.5, featured: true },
    { paintingId: 'delft-courtyard', wall: 0, offset: 2.75, centerHeight: 1.55 },
    { paintingId: 'little-street', wall: 1, offset: 2.55, centerHeight: 1.55 },
  ],
  annexes: [
    {
      opening: { wall: 0, offset: 0, width: COURTYARD.frame.width },
      outline: [
        [-1.4, 1],
        [-1.4, 0.85],
        [-3.6, 0.85],
        [-3.6, -0.86],
        [-1.68, -0.86],
        [-1.68, -5.4],
        [-0.58, -5.4],
        [-0.58, -0.86],
        [-0.26, -0.86],
        [-0.26, -0.6],
        [1.15, -0.6],
        [1.15, -1.15],
        [1.9, -1.15],
        [1.9, 0.85],
        [1.4, 0.85],
        [1.4, 1],
      ],
    },
    {
      // Through the east frame: the landing, the stair down along the house front to the quay, the bridge, the street.
      opening: { wall: 1, offset: 0, width: STREET.frame.width },
      outline: [
        [4, 5 - STREET.frame.width / 2],
        [STREET.houseX, 5 - STREET.frame.width / 2],
        [STREET.houseX, STREET.landing.z0],
        [STREET.landing.x1, STREET.landing.z0],
        // Down the stair's open side (a drop to the canal), round the quay, over the bridge.
        [STREET.landing.x1, STREET.stairEnd],
        [STREET.canal.x0 + 0.25, STREET.stairEnd],
        [STREET.canal.x0 + 0.25, STREET.bridge.z0],
        [STREET.canal.x1, STREET.bridge.z0],
        // Along the canal's edge on the street side, and round the street.
        [STREET.canal.x1, STREET.walk.z0],
        [STREET.walk.x1, STREET.walk.z0],
        [STREET.walk.x1, STREET.walk.z1],
        [STREET.houseX, STREET.walk.z1],
        [STREET.houseX, 5 + STREET.frame.width / 2],
        [4, 5 + STREET.frame.width / 2],
      ],
    },
  ],
  levels: [
    { outline: [[4, STREET.landing.z0], [STREET.landing.x1, STREET.landing.z0], [STREET.landing.x1, STREET.landing.z1], [4, STREET.landing.z1]], y: 0 },
    {
      outline: [[STREET.houseX, STREET.landing.z1], [STREET.landing.x1, STREET.landing.z1], [STREET.landing.x1, STREET.stairEnd], [STREET.houseX, STREET.stairEnd]],
      y: 0,
      ramp: { from: [4.7, STREET.landing.z1], to: [4.7, STREET.stairEnd], y1: STREET.groundY },
    },
    { outline: [[4, -6], [14, -6], [14, 17], [4, 17]], y: STREET.groundY },
  ],
  blocked: [
    // In the courtyard: the planted bed by the garden wall, and the bucket.
    { kind: 'furniture', outline: [[1.4, -0.7], [1.9, -0.7], [1.9, 0.85], [1.4, 0.85]] },
    { kind: 'furniture', outline: rotatedRect([1.05, 0.18], 0.34, 0.34, 0, 0.03) },
    { kind: 'wall', outline: wallPiece(3, KITCHEN_DOOR.z0) },
    { kind: 'wall', outline: wallPiece(KITCHEN_DOOR.z1, 6.4) },
    { kind: 'furniture', outline: rotatedRect(KITCHEN_TABLE.center, KITCHEN_TABLE.width, KITCHEN_TABLE.depth, KITCHEN_TABLE.yaw, 0.12) },
    { kind: 'furniture', outline: rotatedRect(HALL_TABLE.center, HALL_TABLE.width, HALL_TABLE.depth, HALL_TABLE.yaw, 0.1) },
    { kind: 'furniture', outline: rotatedRect(WINDOW_TABLE.center, WINDOW_TABLE.width, WINDOW_TABLE.depth, 0, 0.1) },
    { kind: 'furniture', outline: rotatedRect(HALL_VIRGINAL.center, HALL_VIRGINAL.length, HALL_VIRGINAL.depth + 0.15, 0, 0.08) },
    // The chair before the virginal, with the lute on it.
    { kind: 'furniture', outline: rotatedRect([HALL_VIRGINAL.center[0] - 0.2, HALL_VIRGINAL.center[1] + 0.85], 0.55, 0.5, 0.35, 0.05) },
    // The Spanish chair beside it, and the kitchen stool.
    { kind: 'furniture', outline: rotatedRect([-2.4, 2.47], 0.55, 0.5, 2.7, 0.05) },
    { kind: 'furniture', outline: rotatedRect([-5.85, 6.05], 0.3, 0.25, 0, 0.05) },
    { kind: 'furniture', outline: [[3.4, 1.4], [4, 1.4], [4, 3.0], [3.4, 3.0]] },
    { kind: 'furniture', outline: [[-4, 7.5], [-3.6, 7.5], [-3.6, 9.0], [-4, 9.0]] },
    { kind: 'furniture', outline: rotatedRect([-4.75, 3.35], 0.4, 0.4, 0, 0.02) },
    { kind: 'furniture', outline: rotatedRect([-6.38, 3.75], 0.5, 0.5, 0, 0.02) },
    // The foot warmer by the back wall.
    { kind: 'furniture', outline: [[-6.8, 4.0], [-6.3, 4.0], [-6.3, 4.55], [-6.8, 4.55]] },
  ],
  frame: 'blackLacquer',
};
