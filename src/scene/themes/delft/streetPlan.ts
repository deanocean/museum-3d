import { STREET } from '../../../content/rooms/figurative';

/**
 * The plan of Vermeer's *Little Street* as rebuilt across the street from the
 * hall's east frame: where each part of the painting lands on the house fronts.
 * Plain numbers, no three.js, so scripts (scripts/street-facade-spec.ts, for
 * the Blender model of the main house front) can read it too. Room-local metres.
 */
const S = STREET;
const G = S.groundY;
const EYE = 1.65;
/**
 * How much larger things at the house fronts are than their image on the frame. Fixed at the scale of Vermeer's own
 * view (house fronts 12 m from the eye, the frame 2.9 m), so the houses keep their true size in the narrower street.
 */
const K = 12 / 2.9;
/** Where that view puts the cobbles (Vermeer's eye 4.7 m up): the plan is lifted from there to the street's ground. */
const LIFT = G - (EYE - 4.7);

/**
 * Where a point of the painting lies on the house fronts across the street:
 * `u` across the canvas (0 left … 1 right), `v` down it (0 top … 1 bottom).
 * Returns [z, y], room-local: where it stood for Vermeer's eye at his upper
 * window, set down on this street's ground.
 */
export function paintingToFacade(u: number, v: number): [number, number] {
  return [S.eye[1] + (u - 0.5) * S.frame.width * K, LIFT + EYE + (S.frame.height * (1 - v) - EYE) * K];
}
const P = paintingToFacade;
const Z = (u: number) => P(u, 0)[0];
const Y = (v: number) => P(0, v)[1];


/** An opening in a house front at x = facadeX: z along the street, y up. */
export interface Opening {
  z0: number;
  z1: number;
  y0: number;
  y1: number;
}

/** Rectangles [z0, z1, y0, y1] of a house front and its windows, in painting coordinates. */
export const box = (u0: number, u1: number, v0: number, v1: number): Opening => {
  const [z0] = P(u0, 0);
  const [z1] = P(u1, 0);
  return { z0, z1, y0: Y(v1), y1: Y(v0) };
};

/** The main house, after the painting: ground floor window and door, the floors above, the step gable. */
export const HOUSE = {
  left: Z(0.468),
  right: Z(1.13),
  bigWindow: box(0.505, 0.722, 0.495, 0.79),
  bigSplit: Y(0.655),
  door: { ...box(0.777, 0.865, 0.655, 0.82), y0: G + 0.14 },
  doorLight: box(0.786, 0.856, 0.5, 0.645),
  rightWindow: box(0.95, 1.08, 0.49, 0.79),
  redShutter: box(0.885, 0.958, 0.53, 0.67),
  upperL: box(0.65, 0.79, 0.25, 0.395),
  upperR: box(0.875, 1.015, 0.25, 0.395),
  upperSplit: Y(0.33),
  gableWindow: box(0.8, 0.855, 0.075, 0.17),
  limeTop: Y(0.64),
};
export const YARD = { left: Z(0.175), top: Y(0.585), arch: box(0.2, 0.325, 0.66, 0.82), gang: box(0.355, 0.458, 0.645, 0.82) };
/** The round-headed niche over the main door, after the painting: its sides, the spring of its arch, its foot at the door's lintel. */
export const NICHE = (() => {
  const z0 = Z(0.768);
  const z1 = Z(0.873);
  const r = (z1 - z0) / 2;
  return { z0, z1, y0: HOUSE.door.y1 + 0.12, spring: Y(0.43) - r, r };
})();


/** Outline of the main house front in painting coordinates [u, v], the two-stepped gable after the painting; its feet go to the ground. */
export const GABLE: [number, number][] = [
  [0.468, 0.82], [0.468, 0.205], [0.525, 0.205], [0.525, 0.275], [0.552, 0.275], [0.552, 0.205], [0.607, 0.205],
  [0.607, 0.03], [0.66, 0.03], [0.66, 0.1], [0.69, 0.1], [0.69, 0.03], [0.745, 0.03], [0.745, -0.05],
  [0.855, -0.05], [0.855, 0.03], [0.91, 0.03], [0.91, 0.1], [0.94, 0.1], [0.94, 0.03], [0.993, 0.03],
  [0.993, 0.205], [1.05, 0.205], [1.05, 0.262], [1.063, 0.262], [1.063, 0.205], [1.13, 0.205], [1.13, 0.82],
];
