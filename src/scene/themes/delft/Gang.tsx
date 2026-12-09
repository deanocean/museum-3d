import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { ambience } from '../../../audio/ambience';
import * as THREE from 'three';
import { scannedMaterial } from '../../../lib/scannedMaterial';
import { useMuseum } from '../../../state/store';
import type { Passage } from '../../../world/world';
import { introTexture } from '../../Passage';
import { FRONT_DOOR_SIZE } from '../../../content/rooms/figurative';
import { CrossWindow, Prop, Reveal, WindowGlow } from './parts';
import { BRICK_TILE, brickHerringbone, DELFT_TILE, delftTiles, glassTint, leadCames } from './textures';

/**
 * How far along the gang the visitor is, 0 at the lobby to 1 at the front
 * door (0 outside it). Read each frame by the painterly filter, which comes
 * on gradually down the gang instead of at a threshold.
 */
export const gangProgress = { value: 0 };

/**
 * The approach to the Delft house: a gang, the narrow side passage of a
 * Dutch town house, as de Hooch painted them. Whitewashed walls over a row
 * of Delft tiles, brick paving in herringbone, a beamed ceiling, one small
 * high window onto a courtyard, a lantern by the front door at the end.
 *
 * Local frame: +z runs from the lobby (a) to the house's front door (b).
 * As the visitor steps in, the house loads and goes on screen behind the
 * closed door while the lobby stays drawn behind them, so nothing in view
 * ever changes at once: the house's own lights reach only into the house,
 * and the painterly look deepens step by step down the gang.
 */
export function DelftGang({ passage }: { passage: Passage }) {
  const { a, b, width: w, height: h, length: L, rotationY, leadsTo, doorWidths } = passage;
  const id = leadsTo.def.id;
  const door = leadsTo.def.doorways[0];
  const mats = useMemo(() => {
    const floorMap = brickHerringbone().clone();
    floorMap.repeat.set(w / BRICK_TILE, L / BRICK_TILE);
    floorMap.needsUpdate = true;
    const tiles = delftTiles().clone();
    tiles.repeat.set(L / (8 * DELFT_TILE), 1);
    tiles.needsUpdate = true;
    return {
      plaster: scannedMaterial('painted_plaster_wall', { uvTile: 1, color: '#e9e1cf', useColorMap: false, normalScale: 1.1 }, { color: '#e2d9c6' }),
      lobbyFace: new THREE.MeshStandardMaterial({ color: '#d9d0bf', roughness: 0.95 }),
      floor: new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.85 }),
      tiles: new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.25 }),
      beam: scannedMaterial('medieval_wood', { uvTile: 1, color: '#6b5038', roughness: 0.9 }, { color: '#4a3626' }),
      oak: scannedMaterial('medieval_wood', { uvTile: 1, color: '#a07a52', roughness: 0.85, normalScale: 0.5 }, { color: '#6a4c32' }),
      stone: new THREE.MeshStandardMaterial({ color: '#cfc6b2', roughness: 0.8 }),
      board: new THREE.MeshStandardMaterial({ color: '#3a2c20', roughness: 0.55 }),
      blueStone: new THREE.MeshStandardMaterial({ color: '#59606a', roughness: 0.6 }),
      iron: new THREE.MeshStandardMaterial({ color: '#1e1b18', metalness: 0.6, roughness: 0.55 }),
      flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 1.1) }),
      glass: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.25, 0.8), transparent: true, opacity: 0.35, depthWrite: false }),
    };
  }, [w, L]);
  const intro = useMemo(() => introTexture(leadsTo.def.name.zh, leadsTo.def.subtitle.zh, leadsTo.def.intro), [leadsTo]);

  // Where the visitor is along the passage: sets approachOf / atDoorOf.
  const origin = useMemo(() => new THREE.Vector2(a[0], a[1]), [a]);
  const along = useMemo(() => new THREE.Vector2(b[0] - a[0], b[1] - a[1]).normalize(), [a, b]);
  const last = useRef<{ approach: string | null; door: string | null }>({ approach: null, door: null });
  useFrame((state) => {
    const p = state.camera.position;
    const dx = p.x - origin.x;
    const dz = p.z - origin.y;
    const s = dx * along.x + dz * along.y;
    const across = Math.abs(dx * along.y - dz * along.x);
    const inside = across < w / 2 + 0.2 && s > -0.1 && s < L + 0.1;
    gangProgress.value = inside ? THREE.MathUtils.clamp(s / L, 0, 1) : 0;
    // The house starts building a few steps out in the lobby, so its models and textures are ready by the time it shows.
    const nearMouth = s > -5 && s <= 0 && across < w / 2 + 2;
    const approach = inside || nearMouth ? id : null;
    // The whole gang counts as "at the door": the house is on screen from the first step in.
    const atDoor = inside ? id : null;
    if (approach !== last.current.approach || atDoor !== last.current.door) {
      last.current = { approach, door: atDoor };
      useMuseum.setState({ approachOf: approach, atDoorOf: atDoor });
    }
  });

  const mid: [number, number, number] = [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2];
  const lobbyDoor = { w: doorWidths[0], h: 3.8 };
  const transom = { bottom: FRONT_DOOR_SIZE.transom.bottom, top: FRONT_DOOR_SIZE.transom.top };
  const beams = Math.round(L / 0.9);
  const win = { z: 0.6, y0: 1.9, y1: 2.75, w: 0.62 };
  return (
    <group position={mid} rotation-y={rotationY}>
      {/* Floor and walls. */}
      <mesh rotation-x={-Math.PI / 2} material={mats.floor} receiveShadow>
        <planeGeometry args={[w, L]} />
      </mesh>
      <SideWall x={w / 2} L={L} h={h} material={mats.plaster} hole={win} />
      <SideWall x={-w / 2} L={L} h={h} material={mats.plaster} />
      {[w / 2, -w / 2].map((x) => (
        <mesh key={x} position={[x - Math.sign(x) * 0.004, DELFT_TILE / 2, 0]} rotation-y={-Math.sign(x) * (Math.PI / 2)} material={mats.tiles} receiveShadow>
          <planeGeometry args={[L, DELFT_TILE]} />
        </mesh>
      ))}
      {/* Ceiling and beams. */}
      {/* A solid ceiling: it also keeps the house's sun (which shines in over the gang) off the passage. */}
      <mesh position={[0, h + 0.06, -0.006]} material={mats.plaster} castShadow>
        <boxGeometry args={[w + 0.2, 0.12, L - 0.012]} />
      </mesh>
      {Array.from({ length: beams - 1 }, (_, k) => (
        <mesh key={k} position={[0, h - 0.09, -L / 2 + (L / beams) * (k + 1)]} material={mats.beam} castShadow>
          <boxGeometry args={[w, 0.18, 0.16]} />
        </mesh>
      ))}

      {/* The lobby end: where the lobby's doorway is taller or wider than the gang, a plain wall closes the gap. */}
      {(lobbyDoor.w > w + 1e-3 || lobbyDoor.h > h + 1e-3) && (
        <EndWall z={-L / 2} faceZ={-1} outerW={lobbyDoor.w} outerH={lobbyDoor.h} holeW={w} holeH={h} material={mats.lobbyFace} />
      )}
      {/* The house end: the front of the house, with its door and the leaded light over it (both belong to the house). */}
      <EndWall z={L / 2} faceZ={1} outerW={w} outerH={h} holeW={door.width} holeH={door.height} transom={transom} material={mats.plaster} />
      <Transom z={L / 2} width={door.width} bottom={transom.bottom} top={transom.top} oak={mats.oak} />
      {/* A blue-stone doorcase round door and light, with a small cornice, as on Delft house fronts. */}
      {/* No face may lie in a plane of the house (its hall wall face, the door's reveals and head): coplanar faces
          flicker on a real GPU. So the stone stops 4 mm short of the wall plane and overlaps the opening by 4 mm. */}
      <group position-z={L / 2 - 0.044}>
        {[
          [-(door.width / 2 + 0.076), transom.top / 2, 0.16, transom.top, 0.08],
          [door.width / 2 + 0.076, transom.top / 2, 0.16, transom.top, 0.08],
          [0, (door.height + transom.bottom) / 2, door.width + 0.02, transom.bottom - door.height + 0.008, 0.06],
          [0, transom.top + 0.06, door.width + 0.42, 0.12, 0.14],
          [0, transom.top + 0.14, door.width + 0.5, 0.04, 0.18],
        ].map(([x, y, sw, sh, d], i) => (
          <mesh key={i} position={[x, y, -d / 2 + 0.04]} material={mats.blueStone} castShadow receiveShadow>
            <boxGeometry args={[sw, sh, d]} />
          </mesh>
        ))}
      </group>
      {/* Blue-stone sills at both ends, where brick meets the lobby's stone and the house's marble. */}
      <mesh position={[0, 0.015, -L / 2 + 0.12]} material={mats.blueStone} receiveShadow>
        <boxGeometry args={[w, 0.03, 0.24]} />
      </mesh>
      <mesh position={[0, 0.015, L / 2 - 0.123]} material={mats.blueStone} receiveShadow>
        <boxGeometry args={[door.width + 0.2, 0.03, 0.24]} />
      </mesh>
      {/* The front door itself, hung at the house's wall and swinging in toward the hall. */}
      <group position-z={L / 2} rotation-y={Math.PI}>
        <group rotation-y={Math.PI}>
          <FrontDoor o={{ offset: 0, width: door.width, bottom: 0, top: door.height }} oak={mats.oak} beam={mats.beam} iron={mats.iron} />
        </group>
      </group>
      {/* Over the door, a stone tablet with the year, as over the gate in de Hooch's courtyard. */}
      <group position={[0, transom.top + 0.36, L / 2 - 0.03]}>
        <mesh material={mats.stone} castShadow receiveShadow>
          <boxGeometry args={[0.9, 0.34, 0.05]} />
        </mesh>
        <mesh position={[0, 0, -0.026]} rotation-y={Math.PI}>
          <planeGeometry args={[0.8, 0.26]} />
          <meshStandardMaterial map={tabletText()} transparent roughness={0.9} />
        </mesh>
      </group>
      {/* A lantern on an iron bracket beside the door. */}
      <group position={[-w / 2 + 0.06, 2.35, L / 2 - 0.55]}>
        <mesh position={[0.12, 0, 0]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.008, 0.008, 0.24, 6]} />
          <meshStandardMaterial color="#1e1b18" metalness={0.5} roughness={0.6} />
        </mesh>
        <group position={[0.24, -0.16, 0]}>
          <mesh>
            <boxGeometry args={[0.13, 0.2, 0.13]} />
            <primitive object={mats.glass} attach="material" />
          </mesh>
          <mesh position={[0, 0.12, 0]}>
            <coneGeometry args={[0.1, 0.08, 4]} />
            <meshStandardMaterial color="#1e1b18" metalness={0.5} roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.02, 0]} material={mats.flame}>
            <sphereGeometry args={[0.012, 8, 6]} />
          </mesh>
          <pointLight color="#ffb46a" intensity={1.6} distance={4.5} decay={2} />
        </group>
      </group>
      {/* The small high window onto a courtyard, with its light. */}
      <group position={[w / 2, 0, win.z]} rotation-y={-Math.PI / 2}>
        <Reveal o={{ offset: 0, width: win.w, bottom: win.y0, top: win.y1 }} depth={0.3} material={mats.plaster} />
        <CrossWindow o={{ offset: 0, width: win.w, bottom: win.y0, top: win.y1 }} depth={0.3} oak={mats.oak} brightness={2.6} view="courtyard" outside={{ distance: 2, size: 5 }} />
        <WindowGlow o={{ offset: 0, width: win.w, bottom: win.y0, top: win.y1 }} intensity={8} />
      </group>
      {/* The gallery's name and introduction, painted on a dark board. */}
      <group position={[-w / 2 + 0.02, 1.65, -L / 2 + 2.2]} rotation-y={Math.PI / 2}>
        <mesh material={mats.board} castShadow>
          <boxGeometry args={[1.3, 0.84, 0.03]} />
        </mesh>
        <mesh position={[0, 0, 0.017]}>
          <planeGeometry args={[1.22, 0.76]} />
          <meshBasicMaterial map={intro} transparent toneMapped={false} />
        </mesh>
      </group>
      {/* A broom left leaning by the door. */}
      <Prop id="wooden_broom" position={[w / 2 - 0.12, 0, L / 2 - 0.35]} rotation={[0.14, 1.2, 0.05]} />
    </group>
  );
}

/** One side wall of the passage at x, facing the middle, with an optional window hole. */
function SideWall({ x, L, h, material, hole }: { x: number; L: number; h: number; material: THREE.Material; hole?: { z: number; y0: number; y1: number; w: number } }) {
  const geo = useMemo(() => {
    const shape = new THREE.Shape([new THREE.Vector2(-L / 2, 0), new THREE.Vector2(L / 2, 0), new THREE.Vector2(L / 2, h), new THREE.Vector2(-L / 2, h)]);
    if (hole) {
      // Wall-local u runs along +z on the right wall and along −z on the left.
      const u = x > 0 ? hole.z : -hole.z;
      shape.holes.push(
        new THREE.Path([
          new THREE.Vector2(u - hole.w / 2, hole.y0),
          new THREE.Vector2(u - hole.w / 2, hole.y1),
          new THREE.Vector2(u + hole.w / 2, hole.y1),
          new THREE.Vector2(u + hole.w / 2, hole.y0),
        ]),
      );
    }
    return new THREE.ShapeGeometry(shape);
  }, [x, L, h, hole]);
  return <mesh geometry={geo} material={material} position={[x, 0, 0]} rotation-y={x > 0 ? -Math.PI / 2 : Math.PI / 2} receiveShadow castShadow />;
}

/** A wall across the passage at z, facing `faceZ`, filling outerW × outerH except a centred hole holeW × holeH on the floor. */
function EndWall({
  z,
  faceZ,
  outerW,
  outerH,
  holeW,
  holeH,
  transom,
  material,
}: {
  z: number;
  faceZ: 1 | -1;
  outerW: number;
  outerH: number;
  holeW: number;
  holeH: number;
  /** A second hole, holeW wide, over the first. */
  transom?: { bottom: number; top: number };
  material: THREE.Material;
}) {
  const geo = useMemo(() => {
    const ow = outerW / 2;
    const hw = holeW / 2;
    const shape = new THREE.Shape([
      new THREE.Vector2(-ow, 0),
      new THREE.Vector2(-hw, 0),
      new THREE.Vector2(-hw, holeH),
      new THREE.Vector2(hw, holeH),
      new THREE.Vector2(hw, 0),
      new THREE.Vector2(ow, 0),
      new THREE.Vector2(ow, outerH),
      new THREE.Vector2(-ow, outerH),
    ]);
    if (transom)
      shape.holes.push(
        new THREE.Path([
          new THREE.Vector2(-hw, transom.bottom),
          new THREE.Vector2(hw, transom.bottom),
          new THREE.Vector2(hw, transom.top),
          new THREE.Vector2(-hw, transom.top),
        ]),
      );
    return new THREE.ShapeGeometry(shape);
  }, [outerW, outerH, holeW, holeH, transom]);
  // A plane faces +z by default; the house end faces back into the passage (−z), the lobby end faces the lobby (−z too).
  return <mesh geometry={geo} material={material} position={[0, 0, z]} rotation-y={faceZ === 1 ? Math.PI : Math.PI} receiveShadow castShadow />;
}

/**
 * The leaded light over the front door: small diamond panes in an oak frame,
 * set in the wall at z and seen from both the gang and the hall.
 */
function Transom({ z, width, bottom, top, oak }: { z: number; width: number; bottom: number; top: number; oak: THREE.Material }) {
  const h = top - bottom;
  const { glass, cames } = useMemo(() => {
    const rep = (t: THREE.Texture) => {
      const c = t.clone();
      c.repeat.set(width / 0.45, h / 0.45);
      c.needsUpdate = true;
      return c;
    };
    return {
      glass: new THREE.MeshBasicMaterial({ map: rep(glassTint()), color: new THREE.Color(1.15, 1.1, 0.98), transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),
      cames: new THREE.MeshBasicMaterial({ map: rep(leadCames()), color: '#2a2622', alphaTest: 0.5, side: THREE.DoubleSide }),
    };
  }, [width, h]);
  const t = 0.06;
  return (
    <group position={[0, bottom + h / 2, z + 0.06]}>
      <mesh material={glass} renderOrder={2}>
        <planeGeometry args={[width, h]} />
      </mesh>
      <mesh position-z={0.012} material={cames}>
        <planeGeometry args={[width, h]} />
      </mesh>
      {/* Frame: a sill and head, and the posts either side, deep enough to read from both rooms. */}
      {/* Inset a few millimetres from the opening, so no face lies in the plane of a reveal (which would flicker). */}
      {[
        [0, -h / 2 + t / 2 + 0.004, width - 0.008, t],
        [0, h / 2 - t / 2 - 0.004, width - 0.008, t],
        [-width / 2 + t / 2 + 0.004, 0, t, h - 0.008],
        [width / 2 - t / 2 - 0.004, 0, t, h - 0.008],
        [0, 0, t * 0.6, h - 0.008],
      ].map(([x, y, sw, sh], i) => (
        <mesh key={i} position={[x, y, 0]} material={oak} castShadow receiveShadow>
          <boxGeometry args={[sw, sh, 0.1]} />
        </mesh>
      ))}
    </group>
  );
}

let tablet: THREE.CanvasTexture | null = null;
function tabletText(): THREE.CanvasTexture {
  if (tablet) return tablet;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 512, 160);
  g.fillStyle = 'rgba(60,50,40,0.85)';
  g.font = 'italic 54px serif';
  g.textAlign = 'center';
  g.fillText('ANNO 1660', 256, 100);
  tablet = new THREE.CanvasTexture(c);
  tablet.colorSpace = THREE.SRGBColorSpace;
  return tablet;
}

/**
 * The house's front door: a Dutch door of panelled oak, split across the
 * middle into an upper and a lower leaf (here hung together), with raised
 * panels on both faces and a brass knob. Hung on its left post, it swings
 * into the hall as the visitor comes near from either side, and closes
 * behind them.
 */
export function FrontDoor({ o, oak, beam, iron }: { o: { offset: number; width: number; bottom: number; top: number }; oak: THREE.Material; beam: THREE.Material; iron: THREE.Material }) {
  const hinge = useRef<THREE.Group>(null);
  const angle = useRef(0);
  const wasOpen = useRef(false);
  const world = useMemo(() => new THREE.Vector3(), []);
  const brass = useMemo(() => new THREE.MeshStandardMaterial({ color: '#c9a259', metalness: 1, roughness: 0.3 }), []);
  useFrame((state, dt) => {
    const g = hinge.current;
    if (!g) return;
    g.getWorldPosition(world);
    const d = Math.hypot(state.camera.position.x - world.x, state.camera.position.z - world.z);
    // Opens within 2.4 m and closes beyond 2.9: a gap, so a visitor standing near the line does not set it flapping.
    const open = wasOpen.current ? d < 2.9 : d < 2.4;
    if (open && !wasOpen.current) ambience.doorLatch();
    wasOpen.current = open;
    const target = open ? 1.5 : 0;
    angle.current += (target - angle.current) * Math.min(1, dt * (open ? 2.2 : 1.6));
    g.rotation.y = angle.current;
  });
  const w = o.width;
  const h = o.top - o.bottom;
  const split = 1.15;
  const stile = 0.13;
  // Raised panels: two across, in the lower leaf one tall pair, in the upper leaf a short pair under a tall pair.
  const rows: [number, number][] = [
    [stile, split - 0.07],
    [split + 0.07, split + 0.55],
    [split + 0.67, h - stile],
  ];
  const pw = (w - 3 * stile) / 2;
  // The leaf is a little larger than the opening and closes against the hall side of the wall, as a door on its
  // rebate: no crack of light round it. Its hinge edge is `lap` beyond the opening.
  const lap = 0.03;
  return (
    <group ref={hinge} position={[o.offset + w / 2 + lap, o.bottom, 0.04]}>
      <mesh position={[-w / 2 - lap, (h + lap) / 2, 0]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[w + 2 * lap, h + lap, 0.06]} />
      </mesh>
      {rows.flatMap(([y0, y1]) =>
        [0, 1].flatMap((col) =>
          [1, -1].map((face) => (
            <mesh
              key={`${y0}-${col}-${face}`}
              position={[-w - lap + stile + pw / 2 + col * (pw + stile), (y0 + y1) / 2, face * 0.034]}
              material={beam}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[pw - 0.04, y1 - y0 - 0.04, 0.012]} />
            </mesh>
          )),
        ),
      )}
      {/* The split between the leaves: a weathered ledge on the gang side. */}
      <mesh position={[-w / 2 - lap, split, -0.045]} material={oak} castShadow>
        <boxGeometry args={[w - 0.02, 0.06, 0.05]} />
      </mesh>
      {/* Brass knob and keyhole plate, on the gang side and the hall side; iron hinges. */}
      {[-1, 1].map((face) => (
        <group key={face} position={[-w - lap + 0.13, split - 0.12, face * 0.045]}>
          <mesh material={brass}>
            <sphereGeometry args={[0.032, 14, 10]} />
          </mesh>
          <mesh position={[0, -0.14, 0]} material={brass}>
            <boxGeometry args={[0.05, 0.1, 0.006]} />
          </mesh>
        </group>
      ))}
      {[0.3, h - 0.3].map((y) => (
        <mesh key={y} position={[-0.12, y, -0.035]} material={iron}>
          <boxGeometry args={[0.24, 0.035, 0.008]} />
        </mesh>
      ))}
    </group>
  );
}
