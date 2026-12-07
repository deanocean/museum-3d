import { useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { pointOnWall, type Wall } from '../lib/geometry';
import { metricPlane } from '../lib/uvPlane';
import { solidSpans, type PlacedRoom } from '../world/world';

export interface RoomShellProps {
  room: PlacedRoom;
  wallMaterial: THREE.Material;
  /** Texture tile size for walls, metres. */
  wallTile?: number;
  /** Skirting board along the foot of every wall; omit for none. */
  skirting?: { material: THREE.Material; height: number };
  /** Moulded frame around each walk-through doorway. */
  architrave?: { material: THREE.Material; width: number };
  /** Rendered inside the room's local frame (floor, ceiling, decor, lights). */
  children?: ReactNode;
}

/**
 * The generic part of every room: walls with doorways cut out, skirting and
 * door frames. Positions everything in the room's local frame; a theme adds
 * the floor, ceiling and decor as children.
 */
export function RoomShell({ room, wallMaterial, wallTile = 3, skirting, architrave, children }: RoomShellProps) {
  const { def, placement } = room;
  const pieces = useMemo(() => buildWallPieces(room, wallTile), [room, wallTile]);

  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      {pieces.map((piece) => (
        <mesh
          key={piece.key}
          geometry={piece.geometry}
          material={wallMaterial}
          position={piece.position}
          rotation-y={piece.rotationY}
          receiveShadow
        />
      ))}
      {skirting &&
        room.walls.flatMap((wall) =>
          solidSpans(wall, def.doorways).map(([from, to]) => (
            <WallStrip
              key={`skirting-${wall.index}-${from}`}
              wall={wall}
              from={from}
              to={to}
              y={skirting.height / 2}
              height={skirting.height}
              depth={0.018}
              material={skirting.material}
            />
          )),
        )}
      {architrave &&
        def.doorways.map((door, i) => {
          const wall = room.walls[door.wall];
          const w = architrave.width;
          const half = door.width / 2 + w / 2;
          return (
            <group key={`arch-${i}`}>
              <WallStrip wall={wall} from={door.offset - half - w / 2} to={door.offset - half + w / 2} y={door.height / 2} height={door.height} depth={0.05} material={architrave.material} />
              <WallStrip wall={wall} from={door.offset + half - w / 2} to={door.offset + half + w / 2} y={door.height / 2} height={door.height} depth={0.05} material={architrave.material} />
              <WallStrip wall={wall} from={door.offset - half - w / 2} to={door.offset + half + w / 2} y={door.height + w / 2} height={w} depth={0.06} material={architrave.material} />
            </group>
          );
        })}
      {children}
    </group>
  );
}

interface WallPiece {
  key: string;
  geometry: THREE.BufferGeometry;
  position: [number, number, number];
  rotationY: number;
}

function buildWallPieces(room: PlacedRoom, tile: number): WallPiece[] {
  const { def } = room;
  const pieces: WallPiece[] = [];
  for (const wall of room.walls) {
    const uBase = wall.length / 2;
    for (const [from, to] of solidSpans(wall, def.doorways)) {
      const [x, z] = pointOnWall(wall, (from + to) / 2);
      pieces.push({
        key: `w${wall.index}-${from.toFixed(3)}`,
        geometry: metricPlane(to - from, def.wallHeight, tile, uBase + from),
        position: [x, def.wallHeight / 2, z],
        rotationY: wall.facingAngle,
      });
    }
    // Lintels above doorways.
    for (const door of def.doorways.filter((d) => d.wall === wall.index)) {
      const h = def.wallHeight - door.height;
      if (h <= 0) continue;
      const [x, z] = pointOnWall(wall, door.offset);
      pieces.push({
        key: `l${wall.index}-${door.offset}`,
        geometry: metricPlane(door.width, h, tile, uBase + door.offset - door.width / 2, door.height),
        position: [x, door.height + h / 2, z],
        rotationY: wall.facingAngle,
      });
    }
  }
  return pieces;
}

interface WallStripProps {
  wall: Wall;
  from: number;
  to: number;
  y: number;
  height: number;
  depth: number;
  material: THREE.Material;
}

/** A thin box laid flat against a wall between two offsets (skirting, frames, rails). */
export function WallStrip({ wall, from, to, y, height, depth, material }: WallStripProps) {
  const [x, z] = pointOnWall(wall, (from + to) / 2, depth / 2);
  return (
    <mesh position={[x, y, z]} rotation-y={wall.facingAngle} material={material} castShadow receiveShadow>
      <boxGeometry args={[to - from, height, depth]} />
    </mesh>
  );
}
