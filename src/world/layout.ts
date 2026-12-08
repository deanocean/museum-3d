import type { Placement } from '../lib/geometry';

/**
 * Where each room sits on the world plan, and which doorways are joined by a
 * short passage. Doorways joined by a passage must face each other exactly;
 * buildWorld() throws if they do not.
 *
 *            ┌─────── night ───────┐     octagon, apothem 6, z = -23 … -11
 *            └────────┬──┬───────────┘
 *                     │  │ passage, 3 m
 *              ┌──────┴──┴──────┐
 *              │     lobby      │       octagon, apothem 8
 *              └────────────────┘
 */
export interface RoomPlacement extends Placement {
  roomId: string;
}

export interface PassageLink {
  /** The room a visitor comes from, usually the lobby. */
  from: { roomId: string; doorway: number };
  /** The gallery the passage leads into: it takes this room's colours and intro text. */
  to: { roomId: string; doorway: number };
}

export const ROOM_PLACEMENTS: readonly RoomPlacement[] = [
  { roomId: 'lobby', position: [0, 0], rotation: 0 },
  { roomId: 'night', position: [0, -17], rotation: 0 },
  // South-east of the lobby, its gate (wall 5) turned to face the lobby's wall 3: 8 + 3 + 9 m out at 135°.
  { roomId: 'figurative', position: [20 * Math.SQRT1_2, 20 * Math.SQRT1_2], rotation: (-3 * Math.PI) / 4 },
];

export const PASSAGES: readonly PassageLink[] = [
  { from: { roomId: 'lobby', doorway: 0 }, to: { roomId: 'night', doorway: 0 } },
  { from: { roomId: 'lobby', doorway: 1 }, to: { roomId: 'figurative', doorway: 0 } },
];

/** Where a visitor appears: just inside the lobby's south side, facing north. */
export const SPAWN = { position: [0, 5.5] as const, yaw: 0 };
