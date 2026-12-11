/**
 * Something that carries the visitor (the garden's boat): while `active`, the
 * player controller takes the visitor's place and eye height from here
 * instead of from walking, adds `yawDelta` to their heading (the boat turning
 * under them; they can still look round freely), and counts them inside
 * `roomId` wherever the carrier goes, over water outside the walkable plan.
 * Written each frame before the controller runs (see garden/Ferry).
 */
export const carrier = {
  active: false,
  roomId: null as string | null,
  /** Eye position, world. */
  x: 0,
  y: 1.65,
  z: 0,
  /** Turn to add to the visitor's heading this frame (radians); the controller zeroes it once applied. */
  yawDelta: 0,
  /** Run by the controller first thing each frame (seconds since the last), so the carrier moves before the eye is placed. */
  tick: null as null | ((dt: number) => void),
  /** Called when the visitor is moved by other means (a debug teleport): the carrier lets go. */
  interrupt: null as null | (() => void),
};
