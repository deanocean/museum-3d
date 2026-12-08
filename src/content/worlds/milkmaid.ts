import type { PaintingWorldDef } from './types';

/**
 * The Milkmaid's kitchen, reconstructed from the painting's perspective.
 *
 * Measured on the 1827 × 2048 room image: the lines of the room run to a
 * vanishing point just above the maid's right hand (590, 960), where Vermeer's
 * pin hole is. The table is set at an angle; its two edges meet the horizon
 * far apart, which puts the focal length near 3200 px (about 35° from top to
 * bottom). The maid's head (cap to chin about 26 cm, 320 px) then sets the
 * scale: Vermeer's eye was low, about 1.08 m above the floor, as if seated;
 * the back wall stands 4.4 m away and the room is about 2 m wide in view.
 */
const TABLE_YAW = 0.48; // radians: the table's right edge runs back and to the right.
const TABLE = { front: [-0.085, -1.6] as const, depth: 1.25, width: 0.9, height: 0.75 };

/** Centre of the table box from its front corner, right edge length and width. */
const tableCenter = (() => {
  const s: [number, number] = [Math.sin(TABLE_YAW), -Math.cos(TABLE_YAW)]; // back along the right edge
  const t: [number, number] = [-Math.cos(TABLE_YAW), -Math.sin(TABLE_YAW)]; // left along the front edge
  return [
    TABLE.front[0] + (s[0] * TABLE.depth + t[0] * TABLE.width) / 2,
    TABLE.height / 2,
    TABLE.front[1] + (s[1] * TABLE.depth + t[1] * TABLE.width) / 2,
  ] as [number, number, number];
})();

export const milkmaidWorld: PaintingWorldDef = {
  id: 'milkmaid',
  paintingId: 'milkmaid',
  camera: { imagePx: [1827, 2048], principalPx: [590, 960], focalPx: 3200, eyeHeight: 1.08 },
  layers: { figure: 'worlds/milkmaid/figure.png', plate: 'worlds/milkmaid/plate.jpg' },
  shapes: [
    // The kitchen: left wall with the window at x = −0.4, back wall at 4.4 m.
    { kind: 'room', min: [-0.4, 0, -4.4], max: [2.6, 3.2, 0.9], skin: 'plate' },
    // The table under its green cloth, set at an angle, cloth to the floor.
    { kind: 'box', center: tableCenter, size: [TABLE.width, TABLE.height, TABLE.depth], yaw: TABLE_YAW, skin: 'paint' },
    // On the table: the bread basket, the earthenware bowl, the stoneware jug, the rolls.
    { kind: 'cylinder', base: [-0.16, 0.75, -1.9], radius: 0.16, height: 0.15, skin: 'paint', occludes: false },
    { kind: 'cylinder', base: [0.03, 0.75, -2.78], radius: 0.13, height: 0.09, skin: 'paint', occludes: false },
    { kind: 'cylinder', base: [-0.2, 0.75, -2.85], radius: 0.06, height: 0.17, skin: 'paint', occludes: false },
    { kind: 'box', center: [0.23, 0.79, -2.3], size: [0.2, 0.08, 0.18], yaw: TABLE_YAW, skin: 'paint', occludes: false },
    // The foot warmer on the floor by the back wall.
    { kind: 'box', center: [1.1, 0.065, -3.75], size: [0.3, 0.13, 0.26], skin: 'plate', occludes: false },
  ],
  figures: [{ depth: 2.65, relief: 0.12 }],
  // Between the painter and the table, up to arm's length of the maid; the
  // table's right edge bounds it on the left.
  walkable: [
    [-0.36, 0.62],
    [2.0, 0.62],
    [2.0, -1.4],
    [1.25, -2.42],
    [0.45, -2.42],
    [-0.085, -1.6],
    [-0.36, -1.45],
  ],
  stream: { from: [0.004, 1.0, -2.62], to: [0.006, 0.84, -2.7], width: 0.008, color: '#f4efe2' },
};
