import type { RoomDef, Vec2 } from '../types';

/**
 * The harbour outside the lobby's west door: the way into the garden of
 * light (garden.ts). Part of the museum's own world, always there: from the
 * middle of the lobby one looks out through the door at a misty dawn, down
 * a few steps and along a path across a strip of lawn to a quay, a boat lying
 * alongside it.
 *
 * Its own plan (metres, local; −z runs out over the water, +x is to the right
 * of a visitor walking out), the wall's outer face at z = 0:
 *
 *                    ↑ mist, the lane out (x = lane.x)
 *                    │
 *          ╭─────────╯
 *      ══ boat ══            z −10.3
 *      ┌─ arch ─┐ quay       z −7.3 … −9.6
 *      └──┐  ┌──┘
 *   lawn  │  │ path          z −1.3 … −7.3
 *       ┌ steps ┐            z 0 … −1.3
 *   ━━━━━ door ━━━━━ the museum's wall
 *
 * Heights and depths are set by the view: from the lectern in the lobby, over
 * the door's sill, the whole boat is seen down to the water.
 *
 * Shared with the Blender model (scripts/blender/harbour.py, through
 * scripts/harbour-spec.ts).
 */
export const HARBOUR = {
  waterY: -0.62,
  quayY: -0.5,
  /** The door through the wall: `depth` is the wall's thickness, from its outer face back to the lobby's. */
  door: { width: 2.6, height: 3.8, depth: 0.8 },
  /** Stone landing at the lobby's level, then two treads down to the path (each step a sixth of a metre). */
  landing: { half: 1.7, z: -0.5 },
  treads: [
    { half: 1.7, z: -0.88, y: -0.165 },
    { half: 1.7, z: -1.26, y: -0.33 },
  ],
  /** Flagstones across the lawn from the steps to the quay, at the quay's height: the harbour stands off from the museum. */
  path: { half: 1.4, z0: -7.3, z1: -1.26 },
  /** The lawn it crosses, from the wall's foot down to the water either side of the quay. */
  lawn: [
    [-9.6, 1.0],
    [-9.2, -2.6],
    [-7.9, -4.6],
    [-6.0, -6.3],
    [-3.9, -8.5],
    [3.9, -8.5],
    [6.4, -6.6],
    [8.6, -5.2],
    [10.4, -2.4],
    [10.8, 1.0],
  ] as Vec2[],
  quay: { x0: -3.4, x1: 3.4, z0: -9.6, z1: -7.3 },
  /** The arch of roses at the quay's edge, over the place to step aboard. */
  arch: { z: -9.38, half: 1.72, spring: 1.7, rise: 0.95 },
  /** The boat lies alongside, broadside to the door (its centre). */
  boat: [0, -10.33] as Vec2,
  /** The posts it is moored to, and the lamp at the quay's corner. */
  posts: [
    [-2.05, -9.48],
    [2.05, -9.48],
  ] as Vec2[],
  lamp: [-3.2, -9.42] as Vec2,
  /** The museum's outer wall: half its length, its height above the lobby's floor. */
  wall: { half: 16, height: 8.6 },
  /** Low banks either side, each with willows. */
  banks: [
    [
      [-5.4, -12.0],
      [-4.6, -14.4],
      [-5.2, -18.0],
      [-8.4, -20.6],
      [-13.6, -19.8],
      [-15.5, -14.6],
      [-13.8, -9.8],
      [-8.6, -9.4],
    ],
    [
      [6.6, -14.6],
      [6.2, -17.4],
      [7.4, -21.0],
      [11.6, -22.8],
      [15.8, -20.0],
      [16.0, -14.4],
      [12.6, -11.4],
      [8.6, -11.8],
    ],
  ] as Vec2[][],
  /** Willows: foot, scale, yaw, which of the garden's trees. */
  willows: [
    { at: [-5.7, -15.8] as Vec2, scale: 1.12, yaw: 0.4, tree: 0 },
    { at: [-11.2, -12.8] as Vec2, scale: 1.1, yaw: 2.2, tree: 1 },
    { at: [8.9, -17.2] as Vec2, scale: 1.05, yaw: 3.6, tree: 1 },
    { at: [13.0, -14.0] as Vec2, scale: 1.0, yaw: 5.1, tree: 0 },
  ],
  /** The sun just clear of the horizon, over the arch from the middle of the lobby, through it from the door: degrees to the right of straight out, and up. */
  sun: { right: -1.7, up: 4.9 },
  /** The boat's way out: off the quay, round, and straight out along x = the last point's. */
  route: [
    [0, -10.33],
    [0.35, -10.65],
    [1.3, -11.15],
    [2.5, -12.2],
    [3.3, -13.8],
    [3.6, -15.8],
    [3.6, -18.4],
  ] as Vec2[],
  /** Walk into this box (through the arch, to the quay's edge) to step aboard. */
  board: { x0: -1.05, x1: 1.05, z0: -9.6, z1: -9.02 },
  /** Where the visitor steps back onto the quay. */
  ashore: [0, -8.4] as Vec2,
} as const;

const { landing: L, treads: T, path: P, quay: Q, door: D } = HARBOUR;
const FOOT = T[T.length - 1];

const OUTLINE: readonly Vec2[] = [
  [-L.half, 0],
  [-FOOT.half, FOOT.z],
  [-P.half, FOOT.z - 0.3],
  [-P.half, Q.z1],
  [Q.x0, Q.z1],
  [Q.x0, Q.z0],
  [Q.x1, Q.z0],
  [Q.x1, Q.z1],
  [P.half, Q.z1],
  [P.half, FOOT.z - 0.3],
  [FOOT.half, FOOT.z],
  [L.half, 0],
];

export const harbour: RoomDef = {
  id: 'harbour',
  // Under the gallery's own name: the lobby's door and the corner label say where this leads.
  name: { zh: '第三室　光之花園', en: 'Gallery III · The Garden of Light' },
  subtitle: { zh: '莫內的池塘・一日', en: "A Day at Monet's Pond" },
  theme: 'harbour',
  polygon: OUTLINE,
  wallHeight: 6,
  doorways: [{ wall: OUTLINE.length - 1, offset: 0, width: D.width, height: D.height }],
  paintings: [],
  onPlan: false,
  levels: [
    {
      outline: [
        [-L.half - 0.5, L.z],
        [L.half + 0.5, L.z],
        [L.half + 0.5, 1],
        [-L.half - 0.5, 1],
      ],
      y: 0,
    },
    ...T.map(({ half, z, y }, i) => {
      const back = i === 0 ? L.z : T[i - 1].z;
      return {
        outline: [
          [-half - 0.5, z],
          [half + 0.5, z],
          [half + 0.5, back],
          [-half - 0.5, back],
        ] as Vec2[],
        y,
      };
    }),
    {
      outline: [
        [-20, -30],
        [20, -30],
        [20, FOOT.z],
        [-20, FOOT.z],
      ],
      y: HARBOUR.quayY,
    },
  ],
  blocked: [],
  frame: 'antiqueGilt',
};
