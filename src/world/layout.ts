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
  // South-east of the lobby, its front door (wall 2) facing the lobby's wall 3 down an 8 m corridor: 8 + 8 + 9 m out at 135°.
  { roomId: 'figurative', position: [25 * Math.SQRT1_2, 25 * Math.SQRT1_2], rotation: (-3 * Math.PI) / 4 },
  // South-west of the lobby, its doorway (local z = 0, wall 17) facing the lobby's wall 5 down a 3 m passage; the ridge runs on away from the lobby.
  { roomId: 'sublime', position: [-11 * Math.SQRT1_2, 11 * Math.SQRT1_2], rotation: (3 * Math.PI) / 4 },
  // West of the lobby, right against its wall: the harbour outside the door of wall 6 (the 0.8 m between is the wall's thickness), its water running on west.
  { roomId: 'harbour', position: [-8.8, 0], rotation: Math.PI / 2 },
  // A world of its own, reached only by the boat from the harbour (scene/themes/harbour/Ferry): no passage. The pond opens away from the lobby.
  { roomId: 'garden', position: [-27, 0], rotation: Math.PI / 2 },
  // East of the lobby, its gatehouse door (local z = 0, wall 17) facing the lobby's wall 2 down an 8 m passage of hanging cloth; the sea opens away from the lobby.
  { roomId: 'ukiyo', position: [16, 0], rotation: -Math.PI / 2 },
  // North-west of the lobby, its doorway (local z = 0, wall 21) facing the lobby's wall 7 down a 3 m passage; the corridor climbs on to the house and the stage beyond.
  { roomId: 'theater', position: [-11 * Math.SQRT1_2, -11 * Math.SQRT1_2], rotation: Math.PI / 4 },
  // North-east of the lobby, its doorway (local z = 0) facing the lobby's wall 1 down a 3 m passage; the nave runs on north-east.
  { roomId: 'temple', position: [11 * Math.SQRT1_2, -11 * Math.SQRT1_2], rotation: -Math.PI / 4 },
];

export const PASSAGES: readonly PassageLink[] = [
  { from: { roomId: 'lobby', doorway: 0 }, to: { roomId: 'night', doorway: 0 } },
  { from: { roomId: 'lobby', doorway: 1 }, to: { roomId: 'figurative', doorway: 0 } },
  { from: { roomId: 'lobby', doorway: 2 }, to: { roomId: 'sublime', doorway: 0 } },
  { from: { roomId: 'lobby', doorway: 3 }, to: { roomId: 'harbour', doorway: 0 } },
  { from: { roomId: 'lobby', doorway: 4 }, to: { roomId: 'ukiyo', doorway: 0 } },
  { from: { roomId: 'lobby', doorway: 5 }, to: { roomId: 'theater', doorway: 0 } },
  { from: { roomId: 'lobby', doorway: 6 }, to: { roomId: 'temple', doorway: 0 } },
];

/** Where a visitor appears: just inside the lobby's south side, facing north. */
export const SPAWN = { position: [0, 5.5] as const, yaw: 0 };
