/**
 * Touch play (phones and tablets): whether this is a touch device, and the
 * on-screen stick's current push, written by ui/TouchControls and read by the
 * player controller each frame.
 */

/**
 * A phone or tablet: no hover and a coarse primary pointer (a touchscreen
 * laptop with a trackpad stays on mouse look). `?touch` in the URL forces it,
 * for trying the touch layout on a desktop.
 */
export const isTouchDevice =
  typeof window !== 'undefined' &&
  (new URLSearchParams(location.search).has('touch') || window.matchMedia?.('(hover: none) and (pointer: coarse)').matches === true);

/** The stick: x to the right, y forward, length 0..1 (1 = pushed to the rim). */
export const touchStick = { x: 0, y: 0 };

/** Below this push the stick does nothing, so a resting thumb does not creep. */
const DEAD = 0.12;
/** Push at which the visitor reaches normal walking pace; past `RUN_FROM` they speed up to the run. */
const WALK_AT = 0.7;
const RUN_FROM = 0.86;

/** Walking speed for a stick push of length `m`, between 0 and `run`. */
export function stickSpeed(m: number, walk: number, run: number): number {
  if (m <= DEAD) return 0;
  if (m < RUN_FROM) return walk * Math.min(1, (m - DEAD) / (WALK_AT - DEAD));
  return walk + (run - walk) * Math.min(1, (m - RUN_FROM) / (1 - RUN_FROM));
}
