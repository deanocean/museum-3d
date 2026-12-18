import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KITCHEN_DOOR, KITCHEN_TABLE } from '../../../content/rooms/figurative';
import type { Vec2 } from '../../../content/types';
import { outlineGeometry } from '../../../lib/uvPlane';
import type { PlacedRoom } from '../../../world/world';
import type { DelftMaterials } from './DelftHouse';
import { BeamedCeiling, CrossWindow, faceOf, Prop, Reveal, WallFace, WallGroup, type Opening } from './parts';
import { DELFT_TILE, delftTiles, terracottaFloor } from './textures';

const HEIGHT = 3.2;
const WALL_DEPTH = 0.32;
/** The Milkmaid's window: wall 4, near the back corner. */
export const KITCHEN_WINDOW: Opening = { offset: 0.6, width: 1.0, bottom: 1.2, top: 2.75 };

/**
 * The kitchen of Vermeer's *Milkmaid*, about 1660, a moment after she has
 * stepped away: milk still in the earthenware pot, the jug set down beside
 * it with a drop on its lip, bread broken in the basket, the foot warmer
 * by the wall. Noon light comes through the window on the left, with its
 * one broken pane, and falls on the bare back wall with its nail.
 */
export function Kitchen({ room, materials: m }: { room: PlacedRoom; materials: DelftMaterials }) {
  const { walls } = room;
  const kitchenFace = useMemo(() => faceOf([-4.2, 3], [-4.2, 6.4], [-1, 0]), []);
  const door: Opening = useMemo(() => {
    const zc = (KITCHEN_DOOR.z0 + KITCHEN_DOOR.z1) / 2;
    return { offset: zc - 4.7, width: KITCHEN_DOOR.z1 - KITCHEN_DOOR.z0, bottom: 0, top: KITCHEN_DOOR.height };
  }, []);
  const floor = useMemo(() => {
    const outline: Vec2[] = [
      [-6.8, 3],
      [-4.0, 3],
      [-4.0, 6.4],
      [-6.8, 6.4],
    ];
    return {
      geo: outlineGeometry(outline, 1),
      mat: new THREE.MeshStandardMaterial({ map: terracottaFloor(), roughness: 0.85 }),
    };
  }, []);

  return (
    <group>
      <mesh geometry={floor.geo} material={floor.mat} receiveShadow />
      <WallFace wall={walls[4]} height={HEIGHT} material={m.kitchenPlaster} openings={[KITCHEN_WINDOW]} />
      <WallFace wall={walls[5]} height={HEIGHT} material={m.kitchenPlaster} />
      <WallFace wall={walls[6]} height={HEIGHT} material={m.kitchenPlaster} />
      <WallFace wall={kitchenFace} height={HEIGHT} material={m.kitchenPlaster} openings={[door]} />
      <WallGroup wall={kitchenFace}>
        {/* Plain oak casing on the kitchen side of the frame door. */}
        {[
          [door.offset - door.width / 2 - 0.05, door.top / 2, 0.1, door.top + 0.1],
          [door.offset + door.width / 2 + 0.05, door.top / 2, 0.1, door.top + 0.1],
          [door.offset, door.top + 0.05, door.width + 0.2, 0.1],
        ].map(([x, y, w, h], i) => (
          <mesh key={i} position={[x, y, 0.02]} material={m.oak} castShadow receiveShadow>
            <boxGeometry args={[w, h, 0.04]} />
          </mesh>
        ))}
      </WallGroup>

      <WallGroup wall={walls[4]}>
        <Reveal o={KITCHEN_WINDOW} depth={WALL_DEPTH} material={m.kitchenPlaster} />
        <CrossWindow o={KITCHEN_WINDOW} depth={WALL_DEPTH} oak={m.oak} broken brightness={2.9} view="courtyard" />
      </WallGroup>

      <TileSkirting wall={walls[5]} />
      <TileSkirting wall={walls[4]} />
      <TileSkirting wall={walls[6]} />

      <BeamedCeiling x0={-6.8} x1={-4.2} z0={3} z1={6.4} y={HEIGHT} spacing={0.85} beam={m.beam} plaster={m.kitchenPlaster} />

      <Table oak={m.oak} />
      <FootWarmer oak={m.oak} />

      {/* On the back wall: the nail (and the hole of another), the wicker basket and the brass pail by the window. */}
      <mesh position={[-6.785, 2.18, 4.75]} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.004, 0.003, 0.05, 6]} />
        <meshStandardMaterial color="#2a2622" metalness={0.6} roughness={0.5} />
      </mesh>
      <mesh position={[-6.798, 2.3, 4.35]} rotation-y={Math.PI / 2}>
        <circleGeometry args={[0.006, 10]} />
        <meshBasicMaterial color="#3a3026" />
      </mesh>
      {/* On the window wall, beside the window: the wicker basket hung by a cord from one hook, the brass pail by its
          iron bail from another, and on the north wall a brass pan by the hole in its handle. */}
      <WallHook at={[-5.05, 2.62, 6.4]} facing={-1} axis="z" />
      <WallHook at={[-5.12, 2.02, 6.4]} facing={-1} axis="z" />
      <group position={[-5.05, 2.2, 6.25]}>
        <Prop id="wicker_basket_02" only="_base" scale={1.35} />
        <Cord from={[-0.13, 0.27, 0]} to={[0, 0.44, 0.1]} />
        <Cord from={[0.13, 0.27, 0]} to={[0, 0.44, 0.1]} />
      </group>
      <group position={[-5.12, 1.6, 6.24]}>
        <Prop id="brass_pot_01" />
        <Bail radius={0.155} rise={0.265} y={0.2} tilt={0.39} />
      </group>
      <WallHook at={[-6.3, 1.79, 3.0]} facing={1} axis="z" />
      <Prop id="brass_pan_01" position={[-6.3, 1.45, 3.01]} rotation-x={Math.PI / 2} />
      <Prop id="ceramic_pot" position={[-6.42, 0, 3.7]} rotation-y={1.2} scale={0.5} />
      {/* Her stool, pushed back from the table as she stood up, and the broom in the corner. */}
      <Prop id="wooden_stool_02" position={[-5.85, 0, 6.05]} rotation-y={0.5} />
      <Prop id="wooden_broom" position={[-6.62, 0, 3.18]} rotation={[0.12, 0.6, -0.12]} />
    </group>
  );
}

/** A single row of Delft tiles along the foot of a wall, as along the Milkmaid's back wall. */
function TileSkirting({ wall }: { wall: ReturnType<typeof faceOf> }) {
  const mat = useMemo(() => {
    const map = delftTiles().clone();
    map.repeat.set(wall.length / (8 * DELFT_TILE), 1);
    map.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map, roughness: 0.22 });
  }, [wall]);
  return (
    <WallGroup wall={wall}>
      <mesh position={[0, DELFT_TILE / 2, 0.006]} material={mat} receiveShadow>
        <planeGeometry args={[wall.length, DELFT_TILE]} />
      </mesh>
    </WallGroup>
  );
}

/** Earthenware: a warm red glaze for the milk pot. */
const earthenware = (mat: THREE.MeshStandardMaterial) => {
  mat.color.set('#c0703c');
  mat.roughness = 0.45;
};

/** Her jug: brown salt-glazed stoneware, not the scan's painted china. */
const stoneware = (mat: THREE.MeshStandardMaterial) => {
  mat.map = null;
  mat.color.set('#7a5434');
  mat.roughness = 0.35;
};

/** Rolls and broken pieces of rye bread: lumpy, crusted, catching points of light. */
function useBread() {
  return useMemo(() => {
    const make = (seed: number, sx: number, sy: number, sz: number, broken: boolean) => {
      const g = mergeVertices(new THREE.IcosahedronGeometry(1, 5));
      const p = g.attributes.position as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const n = Math.sin(v.x * 7 + seed) * Math.sin(v.y * 6 + seed * 2) * Math.sin(v.z * 8 + seed * 3) + 0.3 * Math.sin(v.x * 23 + v.z * 19 + seed);
        let r = 1 + n * 0.06;
        // A broken piece: one side sheared flat.
        if (broken && v.x > 0.3) r *= 0.3 / Math.max(v.x, 0.3) + 0.0;
        v.multiplyScalar(r);
        v.y = Math.max(v.y, -0.55);
        p.setXYZ(i, v.x * sx, v.y * sy, v.z * sz);
      }
      g.computeVertexNormals();
      return g;
    };
    return {
      roll: make(1, 0.06, 0.045, 0.055, false),
      piece: make(2, 0.05, 0.04, 0.045, true),
      piece2: make(3, 0.04, 0.032, 0.05, true),
      cloth: make(4, 0.17, 0.022, 0.12, false),
      loaf: make(5, 0.1, 0.065, 0.085, false),
      crust: new THREE.MeshStandardMaterial({ color: '#a8743a', roughness: 0.45 }),
      crumb: new THREE.MeshStandardMaterial({ color: '#c9a46a', roughness: 0.9 }),
    };
  }, []);
}

/**
 * The table, turned toward the window as in the painting, with the green
 * cloth pushed back and hanging over its near end, and what she left on it.
 * Local frame: x along the table's length, toward the door; z across.
 */
function Table({ oak }: { oak: THREE.Material }) {
  const { center, width, depth, height, yaw } = KITCHEN_TABLE;
  const bread = useBread();
  const cloth = useMemo(() => drapedCloth(width, depth, height), [width, depth, height]);
  const clothMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3f5a52', roughness: 0.95, side: THREE.DoubleSide }), []);
  const milk = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e4ddcc', roughness: 0.35 }), []);
  const blueCloth = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2b4c9e', roughness: 0.95 }), []);
  const top = height;
  const legs: Vec2[] = [
    [-width / 2 + 0.07, -depth / 2 + 0.07],
    [width / 2 - 0.07, -depth / 2 + 0.07],
    [width / 2 - 0.07, depth / 2 - 0.07],
    [-width / 2 + 0.07, depth / 2 - 0.07],
  ];
  return (
    <group position={[center[0], 0, center[1]]} rotation-y={yaw}>
      <mesh position={[0, top - 0.025, 0]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[width, 0.05, depth]} />
      </mesh>
      <mesh position={[0, top - 0.1, 0]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[width - 0.12, 0.1, depth - 0.12]} />
      </mesh>
      {legs.map(([x, z], i) => (
        <mesh key={i} position={[x, (top - 0.05) / 2, z]} material={oak} castShadow receiveShadow>
          <cylinderGeometry args={[0.032, 0.036, top - 0.05, 10]} />
        </mesh>
      ))}
      <mesh position={[0, 0.12, 0]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[width - 0.14, 0.05, 0.05]} />
      </mesh>
      <mesh geometry={cloth} material={clothMat} castShadow receiveShadow />

      {/* The pot she poured into, the milk in it still settling, and her jug beside it. */}
      <Prop id="wooden_bowl_01" position={[-0.32, top, 0.02]} scale={[1.05, 1.25, 1.05]} edit={earthenware} />
      <mesh position={[-0.32, top + 0.07, 0.02]} rotation-x={-Math.PI / 2} material={milk} receiveShadow>
        <circleGeometry args={[0.118, 40]} />
      </mesh>
      <Prop id="jug_01" position={[-0.47, top, -0.25]} rotation-y={2.3} edit={stoneware} />
      {/* A drop on the cloth where the last of the milk fell. */}
      {[
        [-0.12, 0.2, 0.012],
        [-0.08, 0.24, 0.007],
        [-0.16, 0.13, 0.005],
      ].map(([x, z, r], i) => (
        <mesh key={i} position={[x, top + 0.004, z]} rotation-x={-Math.PI / 2} material={milk}>
          <circleGeometry args={[r, 16]} />
        </mesh>
      ))}

      {/* The basket of bread, a blue jug behind it, broken pieces in front. */}
      <Prop id="wicker_basket_01" position={[0.05, top, -0.2]} rotation-y={0.4} />
      <mesh geometry={bread.roll} material={bread.crust} position={[0.0, top + 0.1, -0.22]} rotation={[0.2, 0.5, 0.1]} castShadow />
      <mesh geometry={bread.roll} material={bread.crust} position={[0.1, top + 0.11, -0.16]} rotation={[-0.3, 1.2, 0.2]} castShadow />
      <mesh geometry={bread.piece} material={bread.crust} position={[0.12, top + 0.1, -0.27]} rotation={[0.4, 2.2, -0.3]} castShadow />
      <mesh geometry={bread.piece} material={bread.crust} position={[0.22, top + 0.035, 0.1]} rotation={[0, -0.6, 0]} castShadow receiveShadow />
      <mesh geometry={bread.piece2} material={bread.crust} position={[0.33, top + 0.03, 0.02]} rotation={[0.1, 2.6, 0]} castShadow receiveShadow />
      <mesh geometry={bread.piece2} material={bread.crumb} position={[0.27, top + 0.028, 0.2]} rotation={[0, 0.8, 0.15]} scale={0.6} castShadow receiveShadow />
      <RhenishJug position={[-0.1, top, -0.28]} />
      {/* A whole round loaf beside the basket. */}
      <mesh geometry={bread.loaf} material={bread.crust} position={[0.3, top + 0.05, -0.12]} rotation-y={0.7} castShadow receiveShadow />
      {/* The blue cloth, bunched at the front corner. */}
      <mesh geometry={bread.cloth} material={blueCloth} position={[0.4, top + 0.015, 0.2]} rotation-y={0.4} castShadow receiveShadow />
    </group>
  );
}

/**
 * The tablecloth: lying over the near part of the top and falling over the
 * end toward the door in heavy folds. Built from a grid laid along the
 * table's length: flat on the top, rolled over the edge, then hanging.
 */
function drapedCloth(width: number, depth: number, height: number): THREE.BufferGeometry {
  const flat = 0.42;
  const r = 0.025;
  const hang = 0.5;
  const arc = (Math.PI / 2) * r;
  const L = flat + arc + hang;
  const nu = 80;
  const nv = 40;
  const over = 0.06;
  const geo = new THREE.PlaneGeometry(1, 1, nu, nv);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const edge = width / 2;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5; // along the length, 0 = inner end, 1 = hem
    const v = p.getY(i) + 0.5; // across
    const s = u * L;
    const zc = (v - 0.5) * (depth + 2 * over);
    let x: number;
    let y: number;
    if (s < flat) {
      x = edge - flat + s;
      y = height + 0.004 + Math.sin(v * 9 + s * 4) * 0.002;
    } else if (s < flat + arc) {
      const a = (s - flat) / r;
      x = edge + Math.sin(a) * r;
      y = height + 0.004 - (1 - Math.cos(a)) * r;
    } else {
      const d = s - flat - arc;
      x = edge + r + Math.sin(v * Math.PI * 5 + 0.7) * 0.03 * (d / hang) + 0.01 * (d / hang);
      y = height + 0.004 - r - d;
    }
    // Folds across the hanging part, and the corners falling a little lower.
    const fold = Math.sin(v * Math.PI * 6) * 0.018 * Math.min(1, Math.max(0, (s - flat) / 0.25));
    const corner = Math.abs(v - 0.5) * 2;
    let z = zc + fold * 0.4;
    if (s > flat + arc) {
      x += fold;
      y -= corner * corner * 0.06;
      // Over the sides the cloth falls down a little, too.
    }
    if (Math.abs(zc) > depth / 2 && s < flat + arc) {
      const out = Math.abs(zc) - depth / 2;
      y -= out;
      z = Math.sign(zc) * (depth / 2 + 0.006);
    }
    p.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** The foot warmer: a small wooden box with holes in its lid and an earthenware fire pot inside. */
function FootWarmer({ oak }: { oak: THREE.Material }) {
  const holes = useMemo(() => {
    const out: [number, number][] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push([i * 0.07, j * 0.07]);
    return out;
  }, []);
  return (
    <group position={[-6.52, 0, 4.28]} rotation-y={0.25}>
      {/* Four sides and the lid; the front left open, as in the painting. */}
      <mesh position={[0, 0.25, 0]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[0.28, 0.02, 0.28]} />
      </mesh>
      <mesh position={[-0.13, 0.13, 0]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[0.02, 0.26, 0.28]} />
      </mesh>
      <mesh position={[0, 0.13, -0.13]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[0.28, 0.26, 0.02]} />
      </mesh>
      <mesh position={[0, 0.13, 0.13]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[0.28, 0.26, 0.02]} />
      </mesh>
      <mesh position={[0.13, 0.03, 0]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[0.02, 0.06, 0.28]} />
      </mesh>
      {holes.map(([x, z], i) => (
        <mesh key={i} position={[x, 0.2605, z]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.012, 10]} />
          <meshBasicMaterial color="#140e0a" />
        </mesh>
      ))}
      <mesh position={[0, 0.06, 0]} castShadow>
        <cylinderGeometry args={[0.08, 0.06, 0.12, 16]} />
        <meshStandardMaterial color="#7a4a2c" roughness={0.7} />
      </mesh>
    </group>
  );
}

/** A round blue-grey Rhenish stoneware jug with a narrow neck and a handle, turned on a lathe. */
function RhenishJug(props: { position: [number, number, number] }) {
  const { body, handle, mat } = useMemo(() => {
    const prof: [number, number][] = [
      [0, 0], [0.04, 0], [0.045, 0.01], [0.07, 0.05], [0.078, 0.09], [0.07, 0.13], [0.045, 0.16],
      [0.03, 0.175], [0.03, 0.21], [0.036, 0.225], [0.033, 0.23], [0.026, 0.225],
    ];
    const body = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 32);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.028, 0.205, 0), new THREE.Vector3(0.075, 0.2, 0), new THREE.Vector3(0.085, 0.15, 0), new THREE.Vector3(0.068, 0.11, 0),
    ]);
    const handle = new THREE.TubeGeometry(curve, 16, 0.007, 8, false);
    const mat = new THREE.MeshStandardMaterial({ color: '#5d6f8e', roughness: 0.3 });
    return { body, handle, mat };
  }, []);
  return (
    <group position={props.position} rotation-y={0.8}>
      <mesh geometry={body} material={mat} castShadow receiveShadow />
      <mesh geometry={handle} material={mat} castShadow />
    </group>
  );
}

const IRON = new THREE.MeshStandardMaterial({ color: '#2a2622', metalness: 0.6, roughness: 0.5 });
const CORD = new THREE.MeshStandardMaterial({ color: '#6b5a44', roughness: 0.95 });

/** A forged hook driven into the wall: a square shank out of the plaster, turned up at its end. */
function WallHook({ at, facing }: { at: [number, number, number]; facing: 1 | -1; axis: 'z' }) {
  return (
    <group position={at} scale={[1, 1, facing]}>
      <mesh position={[0, 0, 0.025]} rotation-x={Math.PI / 2} material={IRON} castShadow>
        <boxGeometry args={[0.009, 0.05, 0.009]} />
      </mesh>
      <mesh position={[0, 0.014, 0.048]} material={IRON} castShadow>
        <boxGeometry args={[0.008, 0.03, 0.008]} />
      </mesh>
    </group>
  );
}

/** A thin cord from one point to another (local to its group). */
function Cord({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  const { pos, quat, len } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const d = b.clone().sub(a);
    return { pos: a.clone().add(b).multiplyScalar(0.5), quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), len: d.length() };
  }, [from, to]);
  return (
    <mesh position={pos} quaternion={quat} material={CORD} castShadow>
      <cylinderGeometry args={[0.0035, 0.0035, len, 6]} />
    </mesh>
  );
}

/** A pail's iron bail: an arch from lug to lug over the rim, lifted to its hook. */
function Bail({ radius, rise, y, tilt = 0 }: { radius: number; rise: number; y: number; tilt?: number }) {
  const geo = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = (i / 24) * Math.PI;
      pts.push(new THREE.Vector3(Math.cos(t) * radius, Math.sin(t) * rise, 0));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.004, 6, false);
  }, [radius, rise]);
  return (
    <group position-y={y} rotation-x={tilt}>
      <mesh geometry={geo} material={IRON} castShadow />
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (radius + 0.004), 0, 0]} rotation-z={Math.PI / 2} material={IRON}>
          <cylinderGeometry args={[0.012, 0.012, 0.012, 10]} />
        </mesh>
      ))}
    </group>
  );
}
