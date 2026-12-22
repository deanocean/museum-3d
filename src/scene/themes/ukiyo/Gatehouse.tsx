import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { SEA } from './FarWorld';
import { printMaterial } from './printMaterial';

/**
 * The gatehouse round the passage of hanging cloth, as seen from the sea:
 * a timber-framed hall of white plaster over dark boarding, under a tiled
 * hip-and-gable (irimoya) roof whose eaves lift a little at the edges. The
 * doorway faces the sea (north, −z); the house runs back to the lobby.
 *
 * Room-local; the house spans x ±3.5, z 0 … 8, the door 4.4 × 5.6 m.
 */

const W = 3.5; // half width
const L = 8; // depth
const WALL_H = 6.3;
const DOOR = { half: 2.2, h: 5.6 };

const mats = {
  timber: printMaterial({ color: '#4a3326', grain: 0.6, grainAxis: 'y', grainScale: 14 }),
  board: printMaterial({ color: '#3e2b20', grain: 0.8, grainAxis: 'y', grainScale: 18 }),
  plaster: printMaterial({ color: '#ece2c8', shade: '#c4bca6' }),
  tile: printMaterial({ color: '#5f6a76', shade: '#3e4856', tiles: 0.3, side: THREE.DoubleSide }),
  ridge: printMaterial({ color: '#3b434e', shade: '#2a313b' }),
  sill: printMaterial({ color: '#a29d8e', shade: '#787a7a' }),
  joint: printMaterial({ color: '#4f5054' }),
  gable: printMaterial({ color: '#d9cfb4', shade: '#b9b09a', side: THREE.DoubleSide }),
};

/** Roof: eaves overhang the walls; the ridge runs north-south. */
const ROOF = { x: W + 1.35, z0: -1.35, z1: L + 1.35, eave: 6.45, rise: 4.6, gableAt: 0.46 };

/** Height of a side slope at |x| (eave at ROOF.x, ridge at 0): concave, lifting at the eave. */
function sideY(ax: number) {
  const t = THREE.MathUtils.clamp(1 - ax / ROOF.x, 0, 1);
  return ROOF.eave + ROOF.rise * Math.pow(t, 1.15);
}
/** Height of an end (hip) slope at distance d from its eave, at the same pitch. */
function endY(d: number) {
  const t = THREE.MathUtils.clamp(d / ROOF.x, 0, 1);
  return ROOF.eave + ROOF.rise * Math.pow(t, 1.15);
}

/** The roof as one height field, with a seam of doubled rows at each gable so its face drops sheer. */
function roofGeometry() {
  const gableD = ROOF.gableAt * ROOF.x; // where the hip slope stops and the gable stands
  const gableY = endY(gableD);
  const nx = 64;
  const zs: { z: number; side: -1 | 0 | 1 }[] = [];
  const nz = 72;
  for (let i = 0; i <= nz; i++) zs.push({ z: ROOF.z0 + ((ROOF.z1 - ROOF.z0) * i) / nz, side: 0 });
  // The gable lines, doubled: once on the hip side, once on the gable side.
  const gz = [ROOF.z0 + gableD, ROOF.z1 - gableD];
  zs.push({ z: gz[0], side: -1 }, { z: gz[0], side: 1 }, { z: gz[1], side: 1 }, { z: gz[1], side: -1 });
  zs.sort((a, b) => a.z - b.z || (a.z < (ROOF.z0 + ROOF.z1) / 2 ? a.side - b.side : b.side - a.side));
  const height = (x: number, z: number, side: number) => {
    const s = sideY(Math.abs(x));
    const dEnd = Math.min(z - ROOF.z0, ROOF.z1 - z);
    const onHip = dEnd < gableD - 1e-6 || (Math.abs(dEnd - gableD) < 1e-6 && side === -1);
    return onHip ? Math.min(s, endY(dEnd), gableY) : s;
  };
  const pos: number[] = [];
  const idx: number[] = [];
  zs.forEach(({ z, side }) => {
    for (let i = 0; i <= nx; i++) {
      const x = -ROOF.x + (2 * ROOF.x * i) / nx;
      pos.push(x, height(x, z, side), z);
    }
  });
  for (let j = 0; j < zs.length - 1; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + nx + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geometry: g, gableY, gz };
}

/** A flat ribbon following the roof's side profile across the gable: the bargeboard (hafu). */
function bargeGeometry(depth: number) {
  const pts: THREE.Vector2[] = [];
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const x = -ROOF.x + (2 * ROOF.x * i) / n;
    pts.push(new THREE.Vector2(x, sideY(Math.abs(x))));
  }
  const shape = new THREE.Shape();
  pts.forEach((p, i) => (i ? shape.lineTo(p.x, p.y + 0.02) : shape.moveTo(p.x, p.y + 0.02)));
  [...pts].reverse().forEach((p) => shape.lineTo(p.x, p.y - depth));
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false, curveSegments: 1 });
}

/** The gable's plaster triangle, under the profile and above the hip. */
function gableFaceGeometry(gableY: number) {
  const shape = new THREE.Shape();
  const n = 32;
  const half = ROOF.x * (1 - Math.pow((gableY - ROOF.eave) / ROOF.rise, 1 / 1.15));
  shape.moveTo(-half, gableY);
  for (let i = 0; i <= n; i++) {
    const x = -half + (2 * half * i) / n;
    shape.lineTo(x, sideY(Math.abs(x)) - 0.05);
  }
  shape.lineTo(half, gableY);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

function Box({ at, size, material }: { at: [number, number, number]; size: [number, number, number]; material: THREE.Material }) {
  return (
    <mesh position={at} material={material}>
      <boxGeometry args={size} />
    </mesh>
  );
}

/** One wall face: plaster above dark boarding, posts at the given stations, a tie beam across. */
function WallBays({ from, to, posts }: { from: number; to: number; posts: number[] }) {
  // Drawn along +x in its own frame, facing +z; the caller turns it into place.
  const len = to - from;
  const mid = (from + to) / 2;
  return (
    <group>
      <Box at={[mid, WALL_H / 2, 0]} size={[len, WALL_H, 0.2]} material={mats.plaster} />
      <Box at={[mid, 0.6, 0.06]} size={[len, 1.2, 0.14]} material={mats.board} />
      {/* Wainscot cap, tie beam, and the beam under the eaves. */}
      <Box at={[mid, 1.24, 0.1]} size={[len, 0.08, 0.16]} material={mats.timber} />
      <Box at={[mid, 3.3, 0.1]} size={[len, 0.22, 0.16]} material={mats.timber} />
      <Box at={[mid, WALL_H - 0.18, 0.1]} size={[len + 0.2, 0.36, 0.18]} material={mats.timber} />
      {posts.map((x) => (
        <Box key={x} at={[x, WALL_H / 2, 0.11]} size={[0.26, WALL_H, 0.2]} material={mats.timber} />
      ))}
    </group>
  );
}

export function Gatehouse() {
  const roof = useMemo(roofGeometry, []);
  const barge = useMemo(() => bargeGeometry(0.26), []);
  const gableFace = useMemo(() => gableFaceGeometry(roof.gableY), [roof.gableY]);
  useEffect(() => () => [roof.geometry, barge, gableFace].forEach((g) => g.dispose()), [roof.geometry, barge, gableFace]);
  const ridgeY = ROOF.eave + ROOF.rise;

  return (
    <group>
      {/* The house stands on a stone base rising out of the sea, its courses drawn as dark joints. */}
      <Box at={[0, (0.12 + SEA - 0.5) / 2, L / 2 + 0.1]} size={[2 * W + 0.6, 0.12 - SEA + 0.5, L + 0.4]} material={mats.sill} />
      {[-0.12, -0.4].map((y) => (
        <Box key={y} at={[0, y, L / 2 + 0.1]} size={[2 * W + 0.62, 0.025, L + 0.42]} material={mats.joint} />
      ))}

      {/* The sea face, either side of the door. */}
      {[-1, 1].map((s) => (
        <group key={s} position-z={-0.1} rotation-y={Math.PI} scale-x={s}>
          <WallBays from={DOOR.half + 0.3} to={W} posts={[W - 0.13]} />
        </group>
      ))}
      {/* The corner posts, closing the joint of the two walls. */}
      {[-1, 1].map((s) => (
        <Box key={s} at={[s * W, WALL_H / 2, -0.04]} size={[0.5, WALL_H, 0.6]} material={mats.timber} />
      ))}
      {/* Gate posts and the lintel over the door. */}
      {[-1, 1].map((s) => (
        <Box key={s} at={[s * (DOOR.half + 0.17), WALL_H / 2, 0]} size={[0.36, WALL_H, 0.36]} material={mats.timber} />
      ))}
      <Box at={[0, DOOR.h + 0.18, 0]} size={[2 * DOOR.half + 0.1, 0.36, 0.3]} material={mats.timber} />
      <Box at={[0, DOOR.h + 0.36 + (WALL_H - DOOR.h - 0.36) / 2, -0.05]} size={[2 * DOOR.half, WALL_H - DOOR.h - 0.36, 0.2]} material={mats.plaster} />
      <Box at={[0, WALL_H - 0.18, 0.0]} size={[2 * W + 0.2, 0.36, 0.2]} material={mats.timber} />

      {/* The two long sides. */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * W, 0, L / 2]} rotation-y={(s * Math.PI) / 2}>
          <WallBays from={-L / 2} to={L / 2} posts={[-L / 2 + 0.13, -L / 6, L / 6, L / 2 - 0.13]} />
        </group>
      ))}
      {/* The inside of the side walls, between the house wall and the passage (just clear of the passage's own boards). */}
      {[-1, 1].map((s) => (
        <Box key={s} at={[s * (W + DOOR.half + 0.06) / 2, WALL_H / 2, L / 2]} size={[W - DOOR.half - 0.06, WALL_H, L]} material={mats.board} />
      ))}

      {/* Roof, gables, bargeboards, ridge. */}
      <mesh geometry={roof.geometry} material={mats.tile} />
      {roof.gz.map((z, i) => (
        <group key={i} position-z={z} rotation-y={i ? Math.PI : 0}>
          <mesh geometry={gableFace} material={mats.gable} position-z={0.02} />
          <mesh geometry={barge} material={mats.timber} position-z={-0.12} />
          {/* The gable's lattice: a few slender verticals in the plaster. */}
          {[-1.2, -0.6, 0, 0.6, 1.2].map((x) => (
            <Box key={x} at={[x, (roof.gableY + sideY(Math.abs(x))) / 2 - 0.04, 0.0]} size={[0.06, sideY(Math.abs(x)) - roof.gableY - 0.1, 0.05]} material={mats.timber} />
          ))}
          <Box at={[0, roof.gableY + 0.07, 0]} size={[2 * ROOF.x * (1 - ROOF.gableAt) + 0.1, 0.14, 0.14]} material={mats.timber} />
        </group>
      ))}
      <Box at={[0, ridgeY + 0.18, L / 2]} size={[0.42, 0.42, ROOF.z1 - ROOF.z0 - 2 * ROOF.gableAt * ROOF.x + 0.4]} material={mats.ridge} />
      <Box at={[0, ridgeY + 0.04, L / 2]} size={[0.56, 0.12, ROOF.z1 - ROOF.z0 - 2 * ROOF.gableAt * ROOF.x + 0.3]} material={mats.plaster} />
      {/* Ridge-end tiles (onigawara), standing proud at each gable. */}
      {roof.gz.map((z, i) => (
        <mesh key={i} position={[0, ridgeY + 0.3, z + (i ? 0.1 : -0.1)]} rotation-x={Math.PI / 2} material={mats.ridge}>
          <cylinderGeometry args={[0.4, 0.4, 0.16, 12, 1, false, Math.PI / 2, Math.PI]} />
        </mesh>
      ))}
      {/* Fascia under the eaves, all round. */}
      {[
        [0, ROOF.z0, 2 * ROOF.x, 0],
        [0, ROOF.z1, 2 * ROOF.x, 0],
        [-ROOF.x, (ROOF.z0 + ROOF.z1) / 2, ROOF.z1 - ROOF.z0, Math.PI / 2],
        [ROOF.x, (ROOF.z0 + ROOF.z1) / 2, ROOF.z1 - ROOF.z0, Math.PI / 2],
      ].map(([x, z, len, r], i) => (
        <mesh key={i} position={[x, ROOF.eave - 0.1, z]} rotation-y={r} material={mats.timber}>
          <boxGeometry args={[len, 0.22, 0.08]} />
        </mesh>
      ))}
      {/* Soffit: the boarded underside of the overhang, closing the roof from below. */}
      <mesh position={[0, ROOF.eave - 0.2, L / 2]} rotation-x={Math.PI / 2} material={mats.board}>
        <planeGeometry args={[2 * ROOF.x, ROOF.z1 - ROOF.z0]} />
      </mesh>
    </group>
  );
}
