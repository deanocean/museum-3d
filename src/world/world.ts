import { getPainting } from "../content/paintings";
import { getRoom, ROOMS } from "../content/rooms";
import type {
  Doorway,
  FrameStyle,
  Painting,
  RoomDef,
  Vec2,
} from "../content/types";
import {
  pointInPolygon,
  pointOnWall,
  toWorld,
  wallsOf,
  type Placement,
  type Segment,
  type Wall,
} from "../lib/geometry";
import { PASSAGES, ROOM_PLACEMENTS } from "./layout";

/** Default height of a painting's centre (museum standard ~1.5–1.6 m). */
export const EYE_LEVEL = 1.55;

export interface PlacedRoom {
  def: RoomDef;
  placement: Placement;
  walls: Wall[];
  worldPolygon: Vec2[];
  /** Each annex's outline closed into a polygon, world space (see RoomDef.annexes). */
  worldAnnexes: Vec2[][];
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
  /** Set for a canvas on an easel: how far its top leans back (radians). */
  easelTilt?: number;
  /** Set for a fresco: the picture's outline, metres from its centre (see PaintingPlacement.fresco). */
  fresco?: readonly Vec2[];
}

export interface Passage {
  /** Door centre on the first room's inner wall face, world space. */
  a: Vec2;
  b: Vec2;
  width: number;
  height: number;
  /** Width of each end's doorway (a, then b); equal to `width` unless the room drawn an approach corridor. */
  doorWidths: [number, number];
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

function doorSpan(
  wall: Wall,
  door: Pick<Doorway, "wall" | "offset" | "width">,
): [number, number] {
  const from = door.offset - door.width / 2;
  const to = door.offset + door.width / 2;
  if (from < -wall.length / 2 || to > wall.length / 2) {
    throw new Error(
      `Doorway on wall ${wall.index} does not fit (wall is ${wall.length.toFixed(2)} m).`,
    );
  }
  return [from, to];
}

/** Solid stretches of a wall, as [fromOffset, toOffset] pairs measured from the wall centre. */
export function solidSpans(
  wall: Wall,
  doorways: readonly Pick<Doorway, "wall" | "offset" | "width">[],
): [number, number][] {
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
    worldAnnexes: (def.annexes ?? []).map((a) =>
      a.outline.map((p) => toWorld(p, placement)),
    ),
    doorLinks: def.doorways.map(() => null),
  };
}

/** Lowest a frame may come to the floor; tall works are raised to keep it. */
const MIN_BOTTOM_CLEARANCE = 0.45;
/** Room left around a canvas for its frame and a little air. */
const FRAME_MARGIN = 0.15;

/** Throws when a work would run past its wall, through the ceiling or over an opening. */
function checkFits(
  room: PlacedRoom,
  id: string,
  wall: Wall,
  offset: number,
  w: number,
  h: number,
  centerY: number,
) {
  const where = `Painting "${id}" in "${room.def.id}" wall ${wall.index}`;
  const half = w / 2 + FRAME_MARGIN;
  if (Math.abs(offset) + half > wall.length / 2)
    throw new Error(`${where} runs past the wall ends.`);
  if (centerY + h / 2 + FRAME_MARGIN > room.def.wallHeight)
    throw new Error(`${where} runs into the ceiling.`);
  if (centerY - h / 2 - FRAME_MARGIN < 0)
    throw new Error(`${where} runs into the floor.`);
  const openings = [
    ...room.def.doorways,
    ...(room.def.annexes ?? []).map((a) => a.opening),
    ...(room.def.futureDoors ?? []).map((d) => ({ ...d, width: d.width ?? 2 })),
    ...(room.def.entrance ? [room.def.entrance] : []),
  ];
  for (const o of openings) {
    if (o.wall !== wall.index) continue;
    if (Math.abs(o.offset - offset) < o.width / 2 + half)
      throw new Error(`${where} overlaps an opening.`);
  }
}

function placePaintings(room: PlacedRoom): PlacedPainting[] {
  return room.def.paintings.map((spot) => {
    const painting = getPainting(spot.paintingId);
    const wall = room.walls[spot.wall];
    if (!wall)
      throw new Error(
        `Painting "${spot.paintingId}" hangs on missing wall ${spot.wall} in "${room.def.id}".`,
      );
    const scale = spot.scale ?? 1;
    const widthM = (painting.sizeCm.w / 100) * scale;
    const heightM = (painting.sizeCm.h / 100) * scale;
    const centerHeight =
      spot.centerHeight ??
      Math.max(EYE_LEVEL, heightM / 2 + MIN_BOTTOM_CLEARANCE);
    if (spot.easel) {
      const { at, yaw, tilt } = spot.easel;
      const [x, z] = toWorld(at, room.placement);
      const ahead = toWorld([at[0] + Math.sin(yaw), at[1] + Math.cos(yaw)], room.placement);
      return {
        painting,
        roomId: room.def.id,
        frame: spot.frame ?? room.def.frame,
        featured: spot.featured ?? false,
        position: [x, centerHeight, z] as [number, number, number],
        rotationY: yaw + room.placement.rotation,
        normal: [ahead[0] - x, ahead[1] - z] as Vec2,
        widthM,
        heightM,
        easelTilt: tilt,
      };
    }
    // (A fresco is built into its wall: the room's plan already made room for it.)
    if (!spot.fresco) checkFits(
      room,
      spot.paintingId,
      wall,
      spot.offset,
      widthM,
      heightM,
      centerHeight,
    );
    const local = pointOnWall(wall, spot.offset);
    const [x, z] = toWorld(local, room.placement);
    const normalEnd = toWorld(
      pointOnWall(wall, spot.offset, 1),
      room.placement,
    );
    return {
      painting,
      roomId: room.def.id,
      frame: spot.frame ?? room.def.frame,
      featured: spot.featured ?? false,
      position: [x, centerHeight, z],
      rotationY: wall.facingAngle + room.placement.rotation,
      normal: [normalEnd[0] - x, normalEnd[1] - z],
      widthM,
      heightM,
      fresco: spot.fresco,
    };
  });
}

function roomColliders(room: PlacedRoom): Segment[] {
  const segments: Segment[] = [];
  for (const wall of room.walls) {
    for (const [from, to] of solidSpans(wall, [
      ...room.def.doorways,
      ...(room.def.annexes ?? []).map((a) => a.opening),
    ])) {
      segments.push({
        a: toWorld(pointOnWall(wall, from), room.placement),
        b: toWorld(pointOnWall(wall, to), room.placement),
      });
    }
  }
  for (const { outline } of room.def.annexes ?? []) {
    for (let i = 0; i + 1 < outline.length; i++) {
      segments.push({
        a: toWorld(outline[i], room.placement),
        b: toWorld(outline[i + 1], room.placement),
      });
    }
  }
  for (const { outline, low } of room.def.blocked ?? []) {
    outline.forEach((p, i) => {
      segments.push({
        a: toWorld(p, room.placement),
        b: toWorld(outline[(i + 1) % outline.length], room.placement),
        low,
      });
    });
  }
  return segments;
}

function buildPassage(
  rooms: Map<string, PlacedRoom>,
  link: (typeof PASSAGES)[number],
): Passage {
  const end = (side: { roomId: string; doorway: number }) => {
    const room = rooms.get(side.roomId);
    if (!room)
      throw new Error(`Passage refers to unplaced room "${side.roomId}".`);
    const door = room.def.doorways[side.doorway];
    if (!door)
      throw new Error(`Room "${side.roomId}" has no doorway ${side.doorway}.`);
    const wall = room.walls[door.wall];
    const centre = toWorld(pointOnWall(wall, door.offset), room.placement);
    const inwardEnd = toWorld(
      pointOnWall(wall, door.offset, 1),
      room.placement,
    );
    const inward: Vec2 = [inwardEnd[0] - centre[0], inwardEnd[1] - centre[1]];
    room.doorLinks[side.doorway] =
      side === link.from ? link.to.roomId : link.from.roomId;
    return { door, centre, inward };
  };
  const from = end(link.from);
  const to = end(link.to);
  const name = `${link.from.roomId}#${link.from.doorway} ↔ ${link.to.roomId}#${link.to.doorway}`;
  // The doors must face each other across the passage: opposite inward
  // normals, and the passage running straight along them.
  const facing = from.inward[0] * to.inward[0] + from.inward[1] * to.inward[1];
  const gap = Math.hypot(
    to.centre[0] - from.centre[0],
    to.centre[1] - from.centre[1],
  );
  if (gap < 0.05)
    throw new Error(`Passage ${name} has no length; move the rooms apart.`);
  const along =
    -(
      (to.centre[0] - from.centre[0]) * from.inward[0] +
      (to.centre[1] - from.centre[1]) * from.inward[1]
    ) / gap;
  if (facing > -0.999 || along < 0.999) {
    throw new Error(
      `Passage ${name}: doorways do not face each other (check positions and rotations in layout.ts).`,
    );
  }
  const approach = rooms.get(link.to.roomId)!.def.approach;
  if (
    !approach &&
    (Math.abs(from.door.width - to.door.width) > 1e-6 ||
      Math.abs(from.door.height - to.door.height) > 1e-6)
  ) {
    throw new Error(
      `Doorways joined by a passage must be the same size (${link.from.roomId} ↔ ${link.to.roomId}).`,
    );
  }
  const dx = to.centre[0] - from.centre[0];
  const dz = to.centre[1] - from.centre[1];
  const toRoom = rooms.get(link.to.roomId)!;
  return {
    leadsTo: toRoom,
    a: from.centre,
    b: to.centre,
    width: approach?.width ?? from.door.width,
    height: approach?.height ?? from.door.height,
    doorWidths: [from.door.width, to.door.width],
    rotationY: Math.atan2(dx, dz),
    length: Math.hypot(dx, dz),
  };
}

function passageColliders(p: Passage): Segment[] {
  const ux = (p.b[0] - p.a[0]) / p.length;
  const uz = (p.b[1] - p.a[1]) / p.length;
  const nx = -uz * (p.width / 2);
  const nz = ux * (p.width / 2);
  const segments: Segment[] = [
    { a: [p.a[0] + nx, p.a[1] + nz], b: [p.b[0] + nx, p.b[1] + nz] },
    { a: [p.a[0] - nx, p.a[1] - nz], b: [p.b[0] - nx, p.b[1] - nz] },
  ];
  // Where a doorway is wider than the corridor, close the strip between them.
  (
    [
      [p.a, p.doorWidths[0]],
      [p.b, p.doorWidths[1]],
    ] as const
  ).forEach(([end, doorW]) => {
    if (doorW <= p.width + 1e-6) return;
    const k = doorW / p.width;
    for (const s of [1, -1]) {
      segments.push({
        a: [end[0] + s * nx, end[1] + s * nz],
        b: [end[0] + s * nx * k, end[1] + s * nz * k],
      });
    }
  });
  return segments;
}

export function buildWorld(): World {
  const rooms = new Map<string, PlacedRoom>();
  for (const placement of ROOM_PLACEMENTS) {
    rooms.set(
      placement.roomId,
      placeRoom(getRoom(placement.roomId), placement),
    );
  }
  const unplaced = ROOMS.filter((r) => !rooms.has(r.id)).map((r) => r.id);
  if (unplaced.length)
    console.warn(
      `Rooms defined but not placed in layout.ts: ${unplaced.join(", ")}`,
    );

  const placed = [...rooms.values()];
  checkNoOverlap(placed);
  const passages = PASSAGES.map((link) => buildPassage(rooms, link));
  return {
    rooms: placed,
    passages,
    paintings: placed.flatMap(placePaintings),
    colliders: [
      ...placed.flatMap(roomColliders),
      ...passages.flatMap(passageColliders),
    ],
  };
}

/** Rooms must not overlap: roomAt, fog and sound all assume one room per point. */
function checkNoOverlap(rooms: PlacedRoom[]) {
  const cross = (o: Vec2, a: Vec2, b: Vec2) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const EPS = 1e-6;
  const properlyIntersect = (p1: Vec2, p2: Vec2, q1: Vec2, q2: Vec2) => {
    const d1 = cross(q1, q2, p1);
    const d2 = cross(q1, q2, p2);
    const d3 = cross(p1, p2, q1);
    const d4 = cross(p1, p2, q2);
    return (
      ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) &&
      ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))
    );
  };
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      for (const A of [rooms[i].worldPolygon, ...rooms[i].worldAnnexes])
        for (const B of [rooms[j].worldPolygon, ...rooms[j].worldAnnexes]) {
          const edgesCross = A.some((a1, ai) =>
            B.some((b1, bi) =>
              properlyIntersect(
                a1,
                A[(ai + 1) % A.length],
                b1,
                B[(bi + 1) % B.length],
              ),
            ),
          );
          const contained =
            A.some((p) => pointInPolygon(p, B)) ||
            B.some((p) => pointInPolygon(p, A));
          if (edgesCross || contained)
            throw new Error(
              `Rooms "${rooms[i].def.id}" and "${rooms[j].def.id}" overlap; move one in layout.ts.`,
            );
        }
    }
  }
}

export const WORLD = buildWorld();

/** The room containing a world point, or null when in a passage. */
export function roomAt(point: Vec2): PlacedRoom | null {
  return (
    WORLD.rooms.find(
      (r) =>
        pointInPolygon(point, r.worldPolygon) ||
        r.worldAnnexes.some((a) => pointInPolygon(point, a)),
    ) ?? null
  );
}
