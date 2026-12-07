import { getPainting } from '../content/paintings';
import { getRoom, ROOMS } from '../content/rooms';
import type { Doorway, FrameStyle, Painting, RoomDef, Vec2 } from '../content/types';
import {
  pointInPolygon,
  pointOnWall,
  toWorld,
  wallsOf,
  type Placement,
  type Segment,
  type Wall,
} from '../lib/geometry';
import { PASSAGES, ROOM_PLACEMENTS } from './layout';

/** Default height of a painting's centre (museum standard ~1.5–1.6 m). */
export const EYE_LEVEL = 1.55;

export interface PlacedRoom {
  def: RoomDef;
  placement: Placement;
  walls: Wall[];
  worldPolygon: Vec2[];
  /** For each doorway, the id of the room the passage behind it leads to. */
  doorLinks: (string | null)[];
}

export interface PlacedPainting {
  painting: Painting;
  roomId: string;
  frame: FrameStyle;
  featured: boolean;
  /** Centre of the canvas surface, world space. */
  position: [number, number, number];
  /** Rotation about Y so the canvas faces into the room. */
  rotationY: number;
  /** Unit vector from the wall into the room, world space. */
  normal: Vec2;
  widthM: number;
  heightM: number;
}

export interface Passage {
  /** Door centre on the first room's inner wall face, world space. */
  a: Vec2;
  b: Vec2;
  width: number;
  height: number;
  rotationY: number;
  length: number;
  /** The gallery this passage leads into (the end that is not the lobby; else the far end). */
  leadsTo: PlacedRoom;
}

export interface World {
  rooms: PlacedRoom[];
  passages: Passage[];
  paintings: PlacedPainting[];
  colliders: Segment[];
}

function doorSpan(wall: Wall, door: Doorway): [number, number] {
  const from = door.offset - door.width / 2;
  const to = door.offset + door.width / 2;
  if (from < -wall.length / 2 || to > wall.length / 2) {
    throw new Error(`Doorway on wall ${wall.index} does not fit (wall is ${wall.length.toFixed(2)} m).`);
  }
  return [from, to];
}

/** Solid stretches of a wall, as [fromOffset, toOffset] pairs measured from the wall centre. */
export function solidSpans(wall: Wall, doorways: readonly Doorway[]): [number, number][] {
  const gaps = doorways
    .filter((d) => d.wall === wall.index)
    .map((d) => doorSpan(wall, d))
    .sort((p, q) => p[0] - q[0]);
  const spans: [number, number][] = [];
  let cursor = -wall.length / 2;
  for (const [from, to] of gaps) {
    if (from > cursor) spans.push([cursor, from]);
    cursor = to;
  }
  if (cursor < wall.length / 2) spans.push([cursor, wall.length / 2]);
  return spans;
}

function placeRoom(def: RoomDef, placement: Placement): PlacedRoom {
  return {
    def,
    placement,
    walls: wallsOf(def.polygon),
    worldPolygon: def.polygon.map((p) => toWorld(p, placement)),
    doorLinks: def.doorways.map(() => null),
  };
}

function placePaintings(room: PlacedRoom): PlacedPainting[] {
  return room.def.paintings.map((spot) => {
    const painting = getPainting(spot.paintingId);
    const wall = room.walls[spot.wall];
    if (!wall) throw new Error(`Painting "${spot.paintingId}" hangs on missing wall ${spot.wall} in "${room.def.id}".`);
    const scale = spot.scale ?? 1;
    const widthM = (painting.sizeCm.w / 100) * scale;
    const heightM = (painting.sizeCm.h / 100) * scale;
    const local = pointOnWall(wall, spot.offset);
    const [x, z] = toWorld(local, room.placement);
    const normalEnd = toWorld(pointOnWall(wall, spot.offset, 1), room.placement);
    return {
      painting,
      roomId: room.def.id,
      frame: spot.frame ?? room.def.frame,
      featured: spot.featured ?? false,
      position: [x, spot.centerHeight ?? EYE_LEVEL, z],
      rotationY: wall.facingAngle + room.placement.rotation,
      normal: [normalEnd[0] - x, normalEnd[1] - z],
      widthM,
      heightM,
    };
  });
}

function roomColliders(room: PlacedRoom): Segment[] {
  const segments: Segment[] = [];
  for (const wall of room.walls) {
    for (const [from, to] of solidSpans(wall, room.def.doorways)) {
      segments.push({
        a: toWorld(pointOnWall(wall, from), room.placement),
        b: toWorld(pointOnWall(wall, to), room.placement),
      });
    }
  }
  for (const { outline } of room.def.blocked ?? []) {
    outline.forEach((p, i) => {
      segments.push({ a: toWorld(p, room.placement), b: toWorld(outline[(i + 1) % outline.length], room.placement) });
    });
  }
  return segments;
}

function buildPassage(rooms: Map<string, PlacedRoom>, link: (typeof PASSAGES)[number]): Passage {
  const end = (side: { roomId: string; doorway: number }) => {
    const room = rooms.get(side.roomId);
    if (!room) throw new Error(`Passage refers to unplaced room "${side.roomId}".`);
    const door = room.def.doorways[side.doorway];
    if (!door) throw new Error(`Room "${side.roomId}" has no doorway ${side.doorway}.`);
    const wall = room.walls[door.wall];
    const centre = toWorld(pointOnWall(wall, door.offset), room.placement);
    const inwardEnd = toWorld(pointOnWall(wall, door.offset, 1), room.placement);
    const inward: Vec2 = [inwardEnd[0] - centre[0], inwardEnd[1] - centre[1]];
    room.doorLinks[side.doorway] = side === link.from ? link.to.roomId : link.from.roomId;
    return { door, centre, inward };
  };
  const from = end(link.from);
  const to = end(link.to);
  const name = `${link.from.roomId}#${link.from.doorway} ↔ ${link.to.roomId}#${link.to.doorway}`;
  // The doors must face each other across the passage: opposite inward
  // normals, and the passage running straight along them.
  const facing = from.inward[0] * to.inward[0] + from.inward[1] * to.inward[1];
  const gap = Math.hypot(to.centre[0] - from.centre[0], to.centre[1] - from.centre[1]);
  if (gap < 0.05) throw new Error(`Passage ${name} has no length; move the rooms apart.`);
  const along = -((to.centre[0] - from.centre[0]) * from.inward[0] + (to.centre[1] - from.centre[1]) * from.inward[1]) / gap;
  if (facing > -0.999 || along < 0.999) {
    throw new Error(`Passage ${name}: doorways do not face each other (check positions and rotations in layout.ts).`);
  }
  if (Math.abs(from.door.width - to.door.width) > 1e-6 || Math.abs(from.door.height - to.door.height) > 1e-6) {
    throw new Error(`Doorways joined by a passage must be the same size (${link.from.roomId} ↔ ${link.to.roomId}).`);
  }
  const dx = to.centre[0] - from.centre[0];
  const dz = to.centre[1] - from.centre[1];
  const fromRoom = rooms.get(link.from.roomId)!;
  const toRoom = rooms.get(link.to.roomId)!;
  return {
    leadsTo: toRoom.def.theme === 'lobby' ? fromRoom : toRoom,
    a: from.centre,
    b: to.centre,
    width: from.door.width,
    height: from.door.height,
    rotationY: Math.atan2(dx, dz),
    length: Math.hypot(dx, dz),
  };
}

function passageColliders(p: Passage): Segment[] {
  const ux = (p.b[0] - p.a[0]) / p.length;
  const uz = (p.b[1] - p.a[1]) / p.length;
  const nx = -uz * (p.width / 2);
  const nz = ux * (p.width / 2);
  return [
    { a: [p.a[0] + nx, p.a[1] + nz], b: [p.b[0] + nx, p.b[1] + nz] },
    { a: [p.a[0] - nx, p.a[1] - nz], b: [p.b[0] - nx, p.b[1] - nz] },
  ];
}

export function buildWorld(): World {
  const rooms = new Map<string, PlacedRoom>();
  for (const placement of ROOM_PLACEMENTS) {
    rooms.set(placement.roomId, placeRoom(getRoom(placement.roomId), placement));
  }
  const unplaced = ROOMS.filter((r) => !rooms.has(r.id)).map((r) => r.id);
  if (unplaced.length) console.warn(`Rooms defined but not placed in layout.ts: ${unplaced.join(', ')}`);

  const placed = [...rooms.values()];
  const passages = PASSAGES.map((link) => buildPassage(rooms, link));
  return {
    rooms: placed,
    passages,
    paintings: placed.flatMap(placePaintings),
    colliders: [...placed.flatMap(roomColliders), ...passages.flatMap(passageColliders)],
  };
}

export const WORLD = buildWorld();

/** The room containing a world point, or null when in a passage. */
export function roomAt(point: Vec2): PlacedRoom | null {
  return WORLD.rooms.find((r) => pointInPolygon(point, r.worldPolygon)) ?? null;
}
