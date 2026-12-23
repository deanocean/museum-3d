import type { BlockedArea, GroundLevel, RoomDef, Vec2 } from '../types';

/**
 * Gallery IV — the sanctuary (神話聖殿): walking into the School of Athens.
 *
 * The hall Raphael painted, built: a tall vaulted nave under Raphael's own ceilings, a crossing whose dome
 * was never closed (sky and sun come in from the top), and at the far end, in
 * a low chapel, the fresco itself at its real size, its painted arch set
 * exactly inside the built one. From the round steps under the dome the eye is
 * level with the fresco's vanishing point, and the painted hall carries on
 * where the built one stops.
 *
 * Every other work spills out of its frame into the place it stands in:
 *  - west arm: open to the sea of the *Birth of Venus*, the painting rising
 *    from a marble shell, its horizon on the real one, roses on the wind;
 *  - east arm: open to the orange grove of the *Primavera*;
 *  - nave, west: a window on the same sea, Titian's *Bacchus and Ariadne* standing in it, the lost ship's sail far out;
 *  - nave, east: the *Sistine Madonna*'s green curtains, drawn on light.
 *
 * Local plan (metres, north is −z), the doorway in the south edge at z = 0:
 *
 *                  ┌──── School of Athens ────┐        z −38
 *                  │          chapel          │
 *        ┌─────────┴──────                ────┴─────────┐ z −30.6
 *   sea  │ Venus         ( steps, dome )      Primavera │ grove
 *        └─────────┐                      ┌─────────────┘ z −21.4
 *                  │ statue        statue │
 *                  │ Bacchus      Madonna │  nave
 *                  │ marble        marble │
 *                  └───────┐      ┌───────┘            z −3
 *                          └─door─┘                    z 0
 */
export const NAVE = { half: 4.6, z0: -3, z1: -21.4, spring: 8, bays: [-6, -12, -18] } as const;
export const CROSSING = { cz: -26, half: 4.6 } as const;
export const ARM = { end: 10, floor: 8.3 } as const;
export const VESTIBULE = { half: 1.6, height: 4.4 } as const;
/** The chapel: its barrel vault springs from `cy`, concentric with the fresco's painted arch. */
export const CHAPEL = { half: 4.2, z1: -38, cy: 1.587, step: 0.12 } as const;
/** The round steps under the dome: radii from the outermost, each `rise` high. */
export const DAIS = { radii: [2.3, 1.95, 1.6], rise: 0.12 } as const;

/**
 * The fresco within its photograph (cropped: source.crop), measured on the
 * picture: metres per share of its width, the painted arch's circle, the
 * pilasters either side and the notch a real door cuts out of it in Rome (a
 * marble block stands there here).
 */
export const FRESCO = {
  width: 7.7,
  height: 5.312,
  /** Arch: centre (from the middle, from the bottom edge) and radius of the painted key pattern's outer edge. */
  arch: { x: -0.017, y: 1.467, r: 3.845 },
  /** The picture below the arch's springing, from the middle. */
  left: -3.56,
  right: 3.6,
  springY: 1.93,
  notch: { x: -2.74, y: 0.775 },
} as const;

export const TEMPLE_OUTLINE: readonly Vec2[] = [
  [-VESTIBULE.half, 0],
  [-VESTIBULE.half, NAVE.z0],
  [-NAVE.half, NAVE.z0],
  [-NAVE.half, NAVE.z1], // wall 2 ends here: nave, west side
  [-ARM.end, NAVE.z1],
  [-ARM.end, -30.6], // wall 4: the sea
  [-CHAPEL.half, -30.6],
  [-CHAPEL.half, CHAPEL.z1],
  [CHAPEL.half, CHAPEL.z1], // wall 7: the fresco
  [CHAPEL.half, -30.6],
  [ARM.end, -30.6],
  [ARM.end, NAVE.z1], // wall 10: the grove
  [NAVE.half, NAVE.z1],
  [NAVE.half, NAVE.z0], // wall 12: nave, east side
  [VESTIBULE.half, NAVE.z0],
  [VESTIBULE.half, 0],
];
export const WALL = { naveWest: 2, west: 4, fresco: 7, east: 10, naveEast: 12, door: 15 } as const;

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  [x0, z0],
  [x0, z1],
  [x1, z1],
  [x1, z0],
];
const disc = (r: number): Vec2[] =>
  Array.from({ length: 32 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    return [Math.cos(a) * r, CROSSING.cz + Math.sin(a) * r] as Vec2;
  });

const BLOCKED: BlockedArea[] = [
  // The water's edge, and the edge of the grass.
  { kind: 'pool', low: true, outline: rect(-ARM.end, NAVE.z1, -ARM.floor, -30.6) },
  { kind: 'furniture', low: true, outline: rect(ARM.floor, NAVE.z1, ARM.end, -30.6) },
  // The step the fresco stands on.
  { kind: 'furniture', low: true, outline: rect(-CHAPEL.half, CHAPEL.z1, CHAPEL.half, CHAPEL.z1 + 0.7) },
  // The window's sill and the Madonna's altar step.
  { kind: 'furniture', low: true, outline: rect(-NAVE.half, -14, -NAVE.half + 0.3, -10) },
  { kind: 'furniture', low: true, outline: rect(NAVE.half - 0.75, -13.9, NAVE.half, -10.1) },
];

const LEVELS: GroundLevel[] = [...DAIS.radii].map((r, i) => ({ outline: disc(r), y: (i + 1) * DAIS.rise })).reverse();

export const temple: RoomDef = {
  id: 'temple',
  name: { zh: '第四室　神話聖殿', en: 'Gallery IV · The Sanctuary' },
  subtitle: { zh: '走進雅典學院', en: 'Inside the School of Athens' },
  theme: 'temple',
  polygon: TEMPLE_OUTLINE,
  wallHeight: 13,
  doorways: [{ wall: WALL.door, offset: 0, width: 2.6, height: 3.8 }],
  intro:
    '文藝復興的畫家發現了透視法：把一面牆畫成一座真的能走進去的殿堂。這裡把拉斐爾畫在《雅典學院》裡的那座殿堂蓋了出來，其他的畫，也都從畫框裡溢到了殿堂外面。',
  paintings: [
    // Set to the window's right, so Ariadne looks out over the open side to the lost ship.
    // (Its painted sea, 0.47 of the way up, is level with the eye and so with the real one behind it.)
    { paintingId: 'bacchus-ariadne', wall: WALL.naveWest, offset: 0.22, centerHeight: 1.7 },
    { paintingId: 'sistine-madonna', wall: WALL.naveEast, offset: 0.2, centerHeight: 2.42 },
    // Both Botticellis a little over life size, to hold their own under the great arches.
    // Its painted horizon (0.61 of the way up) is level with the eye, and so with the real sea's.
    { paintingId: 'birth-of-venus', wall: WALL.west, offset: 0, centerHeight: 1.4, scale: 1.3, featured: true },
    { paintingId: 'primavera', wall: WALL.east, offset: 0, centerHeight: 1.7, scale: 1.2, featured: true },
    { paintingId: 'school-of-athens', wall: WALL.fresco, offset: 0, centerHeight: CHAPEL.step + FRESCO.height / 2, fresco: frescoOutline() },
  ],
  blocked: BLOCKED,
  levels: LEVELS,
  frame: 'gilded',
};

/** The painted picture's own edge (an arch on two straight sides, less the notch), metres from the canvas centre. */
function frescoOutline(): Vec2[] {
  const { arch, left, right, springY, notch, height } = FRESCO;
  const y = (v: number) => v - height / 2;
  const a0 = Math.asin((springY - arch.y) / arch.r);
  const n = 64;
  const top = Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((Math.PI - 2 * a0) * i) / n;
    return [arch.x + arch.r * Math.cos(a), y(arch.y + arch.r * Math.sin(a))] as Vec2;
  });
  return [[notch.x, y(0)], [right, y(0)], [right, y(springY)], ...top, [left, y(springY)], [left, y(notch.y)], [notch.x, y(notch.y)]];
}
