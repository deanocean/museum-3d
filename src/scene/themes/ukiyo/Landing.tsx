import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { DECKS } from '../../../content/rooms/ukiyo';
import { SEA } from './FarWorld';
import { printMaterial } from './printMaterial';

/**
 * Station A, the landing: where one steps out of the cloth onto the sea.
 * A ferry pier of weathered boards on piles, two stone lanterns, a stone
 * basin fed by a bamboo spout, an old black pine leaning out over the
 * water, and the ferry boat tied up at the east edge, waiting.
 * Room-local; the landing deck is x ±5.5, z −7 … 0, its top at y 0.
 */

export const M = {
  deck: (axis: 'x' | 'z') => printMaterial({ color: '#c3a477', shade: '#8a7458', grain: 0.08, planks: { axis, width: 0.3, length: 2.4 } }),
  fascia: printMaterial({ color: '#7d6347', shade: '#5c4836', grain: 0.6, grainAxis: 'x', grainScale: 16 }),
  pile: printMaterial({ color: '#4b3a2d', grain: 0.5, grainAxis: 'y', grainScale: 20 }),
  stone: printMaterial({ color: '#a8a293', shade: '#7a7c7c' }),
  stoneDark: printMaterial({ color: '#8d8a7e', shade: '#62676e' }),
  paper: printMaterial({ color: '#efe1b8', shade: '#cdbb92' }),
  bamboo: printMaterial({ color: '#8f9a5a', shade: '#5d6a48' }),
  pole: printMaterial({ color: '#b3a06a', shade: '#7d6e4a' }),
  water: printMaterial({ color: '#2c5b92', shade: '#2c5b92' }),
  bark: printMaterial({ color: '#4a3a33', shade: '#2e2626', grain: 0.9, grainAxis: 'y', grainScale: 12 }),
  needles: printMaterial({ color: '#2f5238', shade: '#1d3830', grain: 0.9, grainAxis: 'z', grainScale: 34 }),
  needlesLight: printMaterial({ color: '#4a7043', shade: '#2b4a3a', grain: 0.7, grainAxis: 'z', grainScale: 40 }),
  hull: printMaterial({ color: '#b08d62', shade: '#7b6247', grain: 0.7, grainAxis: 'x', grainScale: 10, side: THREE.DoubleSide }),
  boards: printMaterial({ color: '#8d6d4b', shade: '#634c36', grain: 0.2, planks: { axis: 'x', width: 0.22, length: 3 } }),
  rope: printMaterial({ color: '#cbb889', shade: '#93835f' }),
};

/** A deck slab: boards across the way one walks, a darker fascia round the edge, piles under it. */
export function Deck({ rect, piles = true }: { rect: readonly [number, number, number, number]; piles?: boolean }) {
  const [x0, z0, x1, z1] = rect;
  const w = x1 - x0;
  const d = z1 - z0;
  // Boards run across the long way of the slab, so one walks over them.
  const axis = w > d ? 'z' : 'x';
  const pileSpots = useMemo(() => {
    if (!piles) return [];
    const out: [number, number][] = [];
    const along = (a: number, b: number) => {
      const n = Math.max(1, Math.round((b - a) / 1.8));
      return Array.from({ length: n + 1 }, (_, i) => a + 0.12 + ((b - a - 0.24) * i) / n);
    };
    for (const x of along(x0, x1)) out.push([x, z0 + 0.12], [x, z1 - 0.12]);
    for (const z of along(z0, z1).slice(1, -1)) out.push([x0 + 0.12, z], [x1 - 0.12, z]);
    return out;
  }, [x0, z0, x1, z1, piles]);
  return (
    <group>
      <mesh material={M.deck(axis)} position={[(x0 + x1) / 2, -0.04, (z0 + z1) / 2]}>
        <boxGeometry args={[w, 0.08, d]} />
      </mesh>
      {/* Fascia: the deck's thickness, darker, seen from the water. */}
      <mesh material={M.fascia} position={[(x0 + x1) / 2, -0.2, (z0 + z1) / 2]}>
        <boxGeometry args={[w - 0.02, 0.24, d - 0.02]} />
      </mesh>
      {pileSpots.map(([x, z], i) => (
        <mesh key={i} material={M.pile} position={[x, (SEA - 0.4 - 0.3) / 2, z]}>
          <cylinderGeometry args={[0.11, 0.12, -SEA + 0.4 - 0.3 + 0.02, 10]} />
        </mesh>
      ))}
    </group>
  );
}

const INK = new THREE.MeshBasicMaterial({ color: '#171a26', side: THREE.BackSide });

/**
 * A carved key-block line round small stone things, as a printer cuts it:
 * each part gets a shell a little larger than itself, drawn from inside in
 * ink, so its silhouette carries a line all round (the screen pass's
 * line alone is hair-thin on things this small). It keeps about the same width on screen however near
 * one stands, and is never more than `width` metres.
 * Every part is convex (cylinders, boxes, spheres), so scaling it about its
 * own centre gives an even shell; flat parts (water, paper) are skipped.
 */
function Inked({ width = 0.016, children }: { width?: number; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const fit = useRef<((w: number) => void) | null>(null);
  const last = useRef(width);
  useLayoutEffect(() => {
    const g = group.current;
    if (!g) return;
    const shells: THREE.Mesh[] = [];
    const holders: { holder: THREE.Group; metres: THREE.Vector3 }[] = [];
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    const centre = new THREE.Vector3();
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.material === INK) return;
      const geo = m.geometry;
      geo.computeBoundingBox();
      box.copy(geo.boundingBox!);
      box.getSize(size);
      box.getCenter(centre);
      if (Math.min(size.x, size.y, size.z) < 0.02) return;
      // Scaled about the part's centre; the thickness is taken in world metres (the part may itself be scaled).
      const k = new THREE.Vector3().setFromMatrixScale(m.matrix);
      const holder = new THREE.Group();
      holder.position.copy(centre);
      holders.push({ holder, metres: size.clone().multiply(k) });
      const shell = new THREE.Mesh(geo, INK);
      shell.position.copy(centre).negate();
      holder.add(shell);
      m.add(holder);
      shells.push(shell);
    });
    fit.current = (w) => holders.forEach(({ holder, metres }) => holder.scale.set(1 + (2 * w) / metres.x, 1 + (2 * w) / metres.y, 1 + (2 * w) / metres.z));
    fit.current(width);
    last.current = width;
    return () => {
      fit.current = null;
      shells.forEach((sh) => sh.parent?.parent?.remove(sh.parent));
    };
  }, [width]);
  const at = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    if (!group.current) return;
    // Measured to its nearest part: the group's own origin is the floor under it.
    const d = Math.max(0.3, camera.position.distanceTo(group.current.children[0].getWorldPosition(at)) - 0.4);
    const w = Math.min(width, 0.0022 * d);
    if (Math.abs(w - last.current) < last.current * 0.04) return;
    last.current = w;
    fit.current?.(w);
  });
  return <group ref={group}>{children}</group>;
}

/** A Kasuga-style stone lantern, about 2 m tall. */
function StoneLantern({ at, turn = 0 }: { at: [number, number]; turn?: number }) {
  return (
    <Inked>
    <group position={[at[0], 0, at[1]]} rotation-y={turn}>
      <mesh material={M.stoneDark} position-y={0.09}>
        <cylinderGeometry args={[0.36, 0.4, 0.18, 6]} />
      </mesh>
      <mesh material={M.stone} position-y={0.24}>
        <cylinderGeometry args={[0.22, 0.32, 0.12, 6]} />
      </mesh>
      <mesh material={M.stone} position-y={0.7}>
        <cylinderGeometry args={[0.1, 0.12, 0.82, 12]} />
      </mesh>
      {/* Rings round the post's middle. */}
      <mesh material={M.stoneDark} position-y={0.72}>
        <cylinderGeometry args={[0.13, 0.13, 0.05, 12]} />
      </mesh>
      <mesh material={M.stone} position-y={1.2}>
        <cylinderGeometry args={[0.32, 0.18, 0.18, 6]} />
      </mesh>
      {/* Fire box: stone posts round paper windows. */}
      <mesh material={M.paper} position-y={1.47}>
        <cylinderGeometry args={[0.2, 0.2, 0.34, 6]} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={i} material={M.stone} position={[Math.cos((i * Math.PI) / 3) * 0.22, 1.47, Math.sin((i * Math.PI) / 3) * 0.22]}>
          <boxGeometry args={[0.07, 0.36, 0.07]} />
        </mesh>
      ))}
      {/* Roof with lifted corners, and the jewel on top. */}
      <mesh material={M.stone} position-y={1.7}>
        <cylinderGeometry args={[0.1, 0.46, 0.2, 6]} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={i} material={M.stone} position={[Math.cos(((i + 0.5) * Math.PI) / 3) * 0.43, 1.63, Math.sin(((i + 0.5) * Math.PI) / 3) * 0.43]} rotation-y={-((i + 0.5) * Math.PI) / 3}>
          <boxGeometry args={[0.1, 0.1, 0.06]} />
        </mesh>
      ))}
      <mesh material={M.stone} position-y={1.84}>
        <cylinderGeometry args={[0.07, 0.1, 0.08, 8]} />
      </mesh>
      <mesh material={M.stone} position-y={1.94}>
        <sphereGeometry args={[0.075, 10, 8]} />
      </mesh>
      <mesh material={M.stone} position-y={2.04}>
        <coneGeometry args={[0.04, 0.09, 8]} />
      </mesh>
    </group>
    </Inked>
  );
}

/** A low natural-stone basin, a bamboo spout running into it, a ladle across the top. */
function StoneBasin({ at }: { at: [number, number] }) {
  return (
    <Inked width={0.014}>
    <group position={[at[0], 0, at[1]]}>
      <mesh material={M.stone} position-y={0.3} scale={[1, 1, 0.85]}>
        <cylinderGeometry args={[0.42, 0.48, 0.6, 9]} />
      </mesh>
      <mesh material={M.water} position-y={0.607} rotation-x={-Math.PI / 2} scale={[1, 0.85, 1]}>
        <circleGeometry args={[0.32, 20]} />
      </mesh>
      {/* A stepping stone before it. */}
      <FlatStone at={[-0.75, 0.1]} size={0.32} turn={0.4} dark />
      {/* Bamboo: a post, then a pipe out over the basin, cut on the slant. */}
      <mesh material={M.bamboo} position={[0.62, 0.55, 0]}>
        <cylinderGeometry args={[0.028, 0.03, 1.1, 10]} />
      </mesh>
      <mesh material={M.bamboo} position={[0.38, 0.98, 0]} rotation-z={Math.PI / 2 + 0.12}>
        <cylinderGeometry args={[0.022, 0.022, 0.55, 10]} />
      </mesh>
      {/* Ladle: handle across the rim, cup at one end. */}
      <mesh material={M.bamboo} position={[-0.05, 0.63, 0.08]} rotation={[0, 0.5, Math.PI / 2]}>
        <cylinderGeometry args={[0.012, 0.012, 0.78, 6]} />
      </mesh>
      <mesh material={M.bamboo} position={[-0.38, 0.65, 0.27]}>
        <cylinderGeometry args={[0.05, 0.05, 0.08, 12]} />
      </mesh>
    </group>
    </Inked>
  );
}

/**
 * A flat natural stone set in the boards or the ground, its top a little domed and its edge
 * broken: a station's stepping stone (stand here and the view is the print's), or the basin's.
 */
export function FlatStone({ at, size = 0.38, turn = 0, dark = false }: { at: readonly [number, number]; size?: number; turn?: number; dark?: boolean }) {
  return (
    <mesh material={dark ? M.stoneDark : M.stone} position={[at[0], 0.025, at[1]]} rotation={[0.08, turn, 0.05]} scale={[1.15, 0.13, 0.9]}>
      <dodecahedronGeometry args={[size, 0]} />
    </mesh>
  );
}

/** A tube along a path, tapering from r0 to r1. */
export function tube(points: [number, number, number][], r0: number, r1: number, seg = 24) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, seg, 1, 8, false);
  // Taper: scale each ring toward its centre.
  const pos = g.attributes.position as THREE.BufferAttribute;
  const ringSize = 9;
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPointAt(t, c);
    const r = THREE.MathUtils.lerp(r0, r1, t);
    for (let j = 0; j < ringSize; j++) {
      const k = i * ringSize + j;
      v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

/** A cushion of pine needles, radius 1: a flat slab with a scalloped rim, rounded over at the top. */
function padGeometry() {
  const shape = new THREE.Shape();
  const n = 11;
  for (let i = 0; i <= n * 8; i++) {
    const a = (i / (n * 8)) * Math.PI * 2;
    const k = (i % 8) / 8;
    // Each scallop a shallow arc bulging outward.
    const r = 0.82 + 0.18 * Math.sin(k * Math.PI);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * 0.78;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 2, curveSegments: 4 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -0.06, 0);
  g.computeVertexNormals();
  return g;
}

/**
 * An old black pine, Hokusai's tree: a trunk that leans out over the water
 * and turns back, limbs held out level, each ending in flat cushions of
 * needles stacked in tiers.
 */
function BlackPine({ at }: { at: [number, number] }) {
  const parts = useMemo(() => {
    const trunk = tube([[0, -0.3, 0], [-0.25, 1.2, 0.05], [-0.9, 2.4, -0.1], [-1.3, 3.4, -0.4], [-1.0, 4.3, -0.7], [-0.6, 5.0, -0.9]], 0.24, 0.07, 32);
    const limbs = [
      tube([[-0.9, 2.4, -0.1], [-0.2, 2.8, -0.9], [0.6, 3.0, -1.6], [1.4, 3.05, -2.0]], 0.09, 0.035),
      tube([[-1.25, 3.3, -0.35], [-2.2, 3.6, -0.6], [-3.0, 3.5, -0.9]], 0.08, 0.03),
      tube([[-1.05, 4.2, -0.68], [-0.2, 4.45, -1.3], [0.5, 4.5, -1.8]], 0.06, 0.025),
      tube([[-0.7, 2.0, 0.0], [-1.6, 2.15, 0.6], [-2.3, 2.1, 0.9]], 0.07, 0.03),
    ];
    // Needle cushions: [x, y, z, radius], flattened.
    const pads: [number, number, number, number][] = [
      [1.3, 3.2, -2.0, 0.85], [0.6, 3.15, -1.6, 0.7], [1.9, 3.05, -2.3, 0.55],
      [-3.0, 3.65, -0.9, 0.8], [-2.4, 3.75, -0.6, 0.6],
      [0.5, 4.65, -1.8, 0.7], [-0.1, 4.6, -1.35, 0.55],
      [-0.6, 5.15, -0.9, 0.75], [-1.1, 5.05, -0.6, 0.5],
      [-2.3, 2.25, 0.9, 0.7], [-1.7, 2.3, 0.6, 0.5],
    ];
    return { trunk, limbs, pads };
  }, []);
  const pad = useMemo(padGeometry, []);
  useEffect(() => () => [parts.trunk, ...parts.limbs, pad].forEach((g) => g.dispose()), [parts, pad]);
  return (
    <group position={[at[0], 0, at[1]]}>
      <mesh geometry={parts.trunk} material={M.bark} />
      {parts.limbs.map((g, i) => (
        <mesh key={i} geometry={g} material={M.bark} />
      ))}
      {parts.pads.map(([x, y, z, r], i) => (
        <group key={i} position={[x, y, z]} rotation-y={i * 1.7} scale={r}>
          <mesh geometry={pad} material={M.needles} />
          {/* A smaller, lighter tier on top: the new growth catching the light. */}
          <mesh geometry={pad} material={M.needlesLight} position-y={0.12} scale={[0.66, 0.8, 0.66]} rotation-y={0.6} />
        </group>
      ))}
    </group>
  );
}

/** The ferry: a long, low wooden boat with a pointed bow, tied to a post by a slack rope. */
export function Ferry({ at, heading, scale = 1 }: { at: [number, number]; heading: number; scale?: number }) {
  const geo = useMemo(() => {
    // Plan outline (x across, y along; bow at +y), extruded up as the hull's sides.
    const outline = (inset: number) => {
      const s = new THREE.Shape();
      const half = 0.78 - inset;
      s.moveTo(-half * 0.8, -3.0 + inset);
      s.lineTo(half * 0.8, -3.0 + inset);
      s.quadraticCurveTo(half, -2.4, half, -1.0);
      s.lineTo(half, 1.2);
      s.quadraticCurveTo(half * 0.95, 2.6, 0, 3.4 - inset * 2);
      s.quadraticCurveTo(-half * 0.95, 2.6, -half, 1.2);
      s.lineTo(-half, -1.0);
      s.quadraticCurveTo(-half, -2.4, -half * 0.8, -3.0 + inset);
      return s;
    };
    const wall = outline(0);
    wall.holes.push(new THREE.Path(outline(0.07).getPoints(24).reverse()));
    const sides = new THREE.ExtrudeGeometry(wall, { depth: 0.5, bevelEnabled: false, curveSegments: 16 });
    const floor = new THREE.ShapeGeometry(outline(0.05), 16);
    return { sides, floor };
  }, []);
  useEffect(() => () => [geo.sides, geo.floor].forEach((g) => g.dispose()), [geo]);
  return (
    <group position={[at[0], SEA - 0.16 * scale, at[1]]} rotation-y={heading} scale={scale}>
      {/* Shape in the xy plane → lay it flat: y becomes −z (bow north), extrusion up. */}
      <group rotation-x={-Math.PI / 2}>
        <mesh geometry={geo.sides} material={M.hull} />
        <mesh geometry={geo.floor} material={M.boards} position-z={0.26} />
      </group>
      {/* Thwarts and the pole lying along the boat. */}
      {[-1.4, 0.6].map((z) => (
        <mesh key={z} material={M.fascia} position={[0, 0.44, z]}>
          <boxGeometry args={[1.5, 0.05, 0.22]} />
        </mesh>
      ))}
      <mesh material={M.pole} position={[0.35, 0.5, -0.2]} rotation-x={Math.PI / 2 - 0.03}>
        <cylinderGeometry args={[0.016, 0.016, 7.2, 8]} />
      </mesh>
    </group>
  );
}

/** Mooring post at the deck's edge and the rope from it to the ferry's bow. */
function Mooring({ post, bow }: { post: [number, number]; bow: [number, number, number] }) {
  const rope = useMemo(() => {
    const a = new THREE.Vector3(post[0], 0.55, post[1]);
    const b = new THREE.Vector3(...bow);
    const mid = a.clone().lerp(b, 0.5);
    mid.y = Math.min(a.y, b.y) - 0.25;
    return new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 16, 0.018, 6, false);
  }, [post, bow]);
  useEffect(() => () => rope.dispose(), [rope]);
  return (
    <group>
      <mesh material={M.pile} position={[post[0], (0.72 + SEA - 0.4) / 2, post[1]]}>
        <cylinderGeometry args={[0.1, 0.12, 0.72 - SEA + 0.4, 10]} />
      </mesh>
      <mesh material={M.pile} position={[post[0], 0.74, post[1]]}>
        <sphereGeometry args={[0.1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh material={M.rope} position={[post[0], 0.55, post[1]]}>
        <torusGeometry args={[0.125, 0.022, 6, 16]} />
      </mesh>
      <mesh geometry={rope} material={M.rope} />
    </group>
  );
}

export function Landing() {
  return (
    <group>
      <Deck rect={DECKS.landing} />
      <StoneLantern at={[-4.95, -6.55]} turn={0.3} />
      <StoneLantern at={[4.7, -6.2]} turn={0.1} />
      <StoneBasin at={[4.25, -1.9]} />
      <BlackPine at={[-5.05, -1.2]} />
      <Ferry at={[7.15, -2.6]} heading={0.06} />
      <Mooring post={[5.35, -4.6]} bow={[7.0, SEA + 0.25, -5.8]} />
    </group>
  );
}
