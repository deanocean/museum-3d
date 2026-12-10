import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { loadGltf } from '../../../lib/loadGltf';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import type { Vec2 } from '../../../content/types';
import type { Wall } from '../../../lib/geometry';
import { curtainWeave, glassTint, leadCames, outsideView } from './textures';

/**
 * Building blocks of the Delft house: wall faces with openings, deep
 * reveals, ebony picture-frame doors, leaded cross-windows, a drawn curtain,
 * beamed ceilings, the painter's footprint and the scanned props.
 * Everything is in the room's local frame.
 */

/** A wall face between two points, facing `inward` (unit, toward the side it is seen from). */
export function faceOf(start: Vec2, end: Vec2, inward: Vec2): Wall {
  const dx = end[0] - start[0];
  const dz = end[1] - start[1];
  const length = Math.hypot(dx, dz);
  return {
    index: -1,
    start,
    end,
    center: [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2],
    length,
    dir: [dx / length, dz / length],
    inward,
    facingAngle: Math.atan2(inward[0], inward[1]),
  };
}

/** A rectangular opening in a wall face: offset of its centre along the wall, width, sill and head heights. */
export interface Opening {
  offset: number;
  width: number;
  bottom: number;
  top: number;
}

/** Wall-local frame: X along the wall (offset), Y up, Z into the room. */
export function WallGroup({ wall, children }: { wall: Wall; children: React.ReactNode }) {
  return (
    <group position={[wall.center[0], 0, wall.center[1]]} rotation-y={wall.facingAngle}>
      {children}
    </group>
  );
}

/** A plastered wall face with openings cut through, UVs in metres. */
export function WallFace({
  wall,
  height,
  openings = [],
  material,
  from = -wall.length / 2,
  to = wall.length / 2,
  bottom = 0,
  castShadow = true,
}: {
  wall: Wall;
  height: number;
  openings?: readonly Opening[];
  material: THREE.Material;
  from?: number;
  to?: number;
  bottom?: number;
  /** Off for a wall whose shadow would fall where light must reach (the hall's courtyard side). */
  castShadow?: boolean;
}) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape([
      new THREE.Vector2(from, bottom),
      new THREE.Vector2(to, bottom),
      new THREE.Vector2(to, height),
      new THREE.Vector2(from, height),
    ]);
    for (const o of openings) {
      const x0 = o.offset - o.width / 2;
      const x1 = o.offset + o.width / 2;
      // A hole that reaches the floor is cut as a notch from the outline instead (a hole may not touch it).
      if (o.bottom <= bottom + 1e-3) continue;
      shape.holes.push(new THREE.Path([new THREE.Vector2(x0, o.bottom), new THREE.Vector2(x0, o.top), new THREE.Vector2(x1, o.top), new THREE.Vector2(x1, o.bottom)]));
    }
    const floorOpenings = openings.filter((o) => o.bottom <= bottom + 1e-3).sort((a, b) => a.offset - b.offset);
    if (floorOpenings.length) {
      // Rebuild the outline walking along the floor, stepping up and over each door.
      const pts: THREE.Vector2[] = [new THREE.Vector2(from, bottom)];
      for (const o of floorOpenings) {
        const x0 = o.offset - o.width / 2;
        const x1 = o.offset + o.width / 2;
        pts.push(new THREE.Vector2(x0, bottom), new THREE.Vector2(x0, o.top), new THREE.Vector2(x1, o.top), new THREE.Vector2(x1, bottom));
      }
      pts.push(new THREE.Vector2(to, bottom), new THREE.Vector2(to, height), new THREE.Vector2(from, height));
      const holes = shape.holes;
      const s2 = new THREE.Shape(pts);
      s2.holes = holes;
      return new THREE.ShapeGeometry(s2);
    }
    return new THREE.ShapeGeometry(shape);
  }, [from, to, bottom, height, openings]);
  return (
    <WallGroup wall={wall}>
      <mesh geometry={geometry} material={material} castShadow={castShadow} receiveShadow />
    </WallGroup>
  );
}

/** The inside faces of an opening through a wall `depth` thick (jambs, sill, head), in wall-local space. */
export function Reveal({ o, depth, material }: { o: Opening; depth: number; material: THREE.Material }) {
  const h = o.top - o.bottom;
  const x0 = o.offset - o.width / 2;
  const x1 = o.offset + o.width / 2;
  return (
    <group position-z={-depth / 2}>
      <mesh position={[x0, o.bottom + h / 2, 0]} rotation-y={Math.PI / 2} material={material} receiveShadow castShadow>
        <planeGeometry args={[depth, h]} />
      </mesh>
      <mesh position={[x1, o.bottom + h / 2, 0]} rotation-y={-Math.PI / 2} material={material} receiveShadow castShadow>
        <planeGeometry args={[depth, h]} />
      </mesh>
      {o.bottom > 0.01 && (
        <mesh position={[o.offset, o.bottom, 0]} rotation-x={-Math.PI / 2} material={material} receiveShadow castShadow>
          <planeGeometry args={[o.width, depth]} />
        </mesh>
      )}
      <mesh position={[o.offset, o.top, 0]} rotation-x={Math.PI / 2} material={material} receiveShadow castShadow>
        <planeGeometry args={[o.width, depth]} />
      </mesh>
    </group>
  );
}

/**
 * A Dutch ebony frame around an opening, as large as a door: a stepped
 * profile (outer bead, broad flat, inner ripple band, sight edge), standing
 * proud of the wall face. The bottom rail is a low threshold to step over.
 */
export function PictureFrameDoor({ o, ebony, ripple, gilt }: { o: Opening; ebony: THREE.Material; ripple: THREE.Material; gilt: THREE.Material }) {
  const h = o.top - o.bottom;
  // Steps of the profile, outside to inside: [width, proud of wall].
  const steps: [number, number, THREE.Material][] = [
    [0.05, 0.08, ebony],
    [0.16, 0.13, ebony],
    [0.05, 0.17, ripple],
    [0.04, 0.12, ebony],
    [0.018, 0.09, gilt],
  ];
  const total = steps.reduce((s, [w]) => s + w, 0);
  const pieces: React.ReactNode[] = [];
  let inset = total;
  steps.forEach(([w, proud, mat], k) => {
    const outerHalfW = o.width / 2 + inset;
    const innerHalfW = outerHalfW - w;
    const topOuter = o.top + inset;
    const cx = o.offset;
    const mid = (outerHalfW + innerHalfW) / 2;
    const span = h + inset;
    pieces.push(
      <mesh key={`l${k}`} position={[cx - mid, o.bottom + span / 2, proud / 2]} material={mat} castShadow receiveShadow>
        <boxGeometry args={[w, span, proud]} />
      </mesh>,
      <mesh key={`r${k}`} position={[cx + mid, o.bottom + span / 2, proud / 2]} material={mat} castShadow receiveShadow>
        <boxGeometry args={[w, span, proud]} />
      </mesh>,
      <mesh key={`t${k}`} position={[cx, topOuter - w / 2, proud / 2]} material={mat} castShadow receiveShadow>
        <boxGeometry args={[outerHalfW * 2, w, proud]} />
      </mesh>,
    );
    inset -= w;
  });
  // Threshold: the bottom rail of the frame, low enough to step over.
  pieces.push(
    <mesh key="sill" position={[o.offset, 0.02, -0.02]} material={ebony} castShadow receiveShadow>
      <boxGeometry args={[o.width + 2 * total, 0.04, 0.3]} />
    </mesh>,
  );
  return <group>{pieces}</group>;
}

/**
 * A leaded cross-window (kruisvenster) set in a wall `depth` thick: oak frame
 * and mullions, which throw their cross onto the floor in the sun, and glass
 * that glows with the daylight outside.
 */
export function CrossWindow({
  o,
  depth,
  oak,
  broken = false,
  brightness = 2.4,
  view = 'street',
  outside = { distance: 3.5, size: 9 },
}: {
  o: Opening;
  depth: number;
  oak: THREE.Material;
  broken?: boolean;
  brightness?: number;
  /** What the window looks onto, painted on a plane a few metres outside. */
  view?: 'street' | 'courtyard';
  /** How far out the painted view hangs, and its size: keep it clear of rooms and passages beyond the wall. */
  outside?: { distance: number; size: number };
}) {
  const { glass, cames, outsideMat } = useMemo(() => {
    const rep = (t: THREE.Texture) => {
      const c = t.clone();
      c.repeat.set(o.width / 0.9, (o.top - o.bottom) / 0.9);
      c.needsUpdate = true;
      return c;
    };
    const b = brightness * 0.55;
    return {
      // Old glass: milky and seedy, so the world outside shows only as soft shapes.
      glass: new THREE.MeshBasicMaterial({ map: rep(glassTint(broken)), color: new THREE.Color(b, b, b * 0.96), transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide }),
      cames: new THREE.MeshBasicMaterial({ map: rep(leadCames(broken)), color: '#2a2622', alphaTest: 0.5, side: THREE.DoubleSide }),
      outsideMat: new THREE.MeshBasicMaterial({ map: outsideView(view), color: new THREE.Color(1.5, 1.48, 1.4) }),
    };
  }, [o.width, o.top, o.bottom, broken, brightness, view]);
  const h = o.top - o.bottom;
  const transom = o.bottom + h * 0.62;
  const t = 0.07;
  const z = -depth * 0.55;
  return (
    <group>
      <mesh position={[o.offset, o.bottom + h / 2, z - 0.01]} material={glass} renderOrder={2}>
        <planeGeometry args={[o.width, h]} />
      </mesh>
      {/* Neither the cames nor the painted view take part in a light bake: the bake's sky stands for what is outside. */}
      <mesh position={[o.offset, o.bottom + h / 2, z - 0.005]} material={cames} userData={{ bake: 'skip' }}>
        <planeGeometry args={[o.width, h]} />
      </mesh>
      <mesh position={[o.offset, o.bottom + h / 2 + outside.size * 0.09, -depth - outside.distance]} material={outsideMat} userData={{ bake: 'skip' }}>
        <planeGeometry args={[outside.size, outside.size]} />
      </mesh>
      {/* Frame, mullion and transom. */}
      {[
        [o.offset, o.top - t / 2, o.width, t],
        [o.offset, o.bottom + t / 2, o.width, t],
        [o.offset - o.width / 2 + t / 2, o.bottom + h / 2, t, h],
        [o.offset + o.width / 2 - t / 2, o.bottom + h / 2, t, h],
        [o.offset, o.bottom + h / 2, t * 0.9, h],
        [o.offset, transom, o.width, t * 0.9],
      ].map(([x, y, w, hh], i) => (
        <mesh key={i} position={[x, y, z]} material={oak} castShadow receiveShadow>
          <boxGeometry args={[w, hh, 0.09]} />
        </mesh>
      ))}
    </group>
  );
}

/** Share of the frame the curtain covers: drawn most of the way, the painting glimpsed beside it. */
const COVER = 0.68;

/** A heavy curtain drawn across an opening on a brass rod: folds hang straight, a little gathered at one side. */
export function Curtain({ o, color }: { o: Opening; color: string }) {
  const { geometry, material } = useMemo(() => {
    const h = o.top - o.bottom + 0.15;
    const w = (o.width + 0.3) * COVER;
    const geo = new THREE.PlaneGeometry(w, h, 120, 12);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const u = (x + w / 2) / w;
      const v = (y + h / 2) / h;
      // Folds deeper at the hem, gathered toward the left edge where it is pulled a little aside.
      // Folds tighter toward the right where it is gathered; the leading edge swags.
      const freq = 6 + 6 * u;
      const depth = 0.035 + 0.03 * (1 - v) + 0.03 * u * u;
      pos.setZ(i, Math.sin(u * freq * Math.PI * 2 + Math.sin(u * 5 + v * 2) * 0.8) * depth + 0.06);
      // The left (leading) edge is tied back: pulled toward the right low down.
      pos.setX(i, x + (1 - u) * (1 - v) * 0.18);
    }
    geo.computeVertexNormals();
    const weave = curtainWeave().clone();
    weave.repeat.set(w * 6, h * 6);
    weave.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95, roughnessMap: weave, bumpMap: weave, bumpScale: 0.6, side: THREE.DoubleSide });
    return { geometry: geo, material: mat };
  }, [o.width, o.top, o.bottom, color]);
  const h = o.top - o.bottom + 0.15;
  const brass = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b08a45', metalness: 0.9, roughness: 0.35 }), []);
  return (
    <group>
      <mesh geometry={geometry} material={material} position={[o.offset + ((o.width + 0.3) * (1 - COVER)) / 2, o.bottom + h / 2 - 0.02, 0.04]} castShadow receiveShadow />
      <mesh position={[o.offset, o.top + 0.12, 0.13]} rotation-z={Math.PI / 2} material={brass} castShadow>
        <cylinderGeometry args={[0.014, 0.014, o.width + 0.5, 12]} />
      </mesh>
    </group>
  );
}

/** Ceiling beams running across a rectangle (x0..x1 × z0..z1, along x), with plaster between. */
export function BeamedCeiling({
  x0,
  x1,
  z0,
  z1,
  y,
  spacing,
  beam,
  plaster,
}: {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
  spacing: number;
  beam: THREE.Material;
  plaster: THREE.Material;
}) {
  const n = Math.max(1, Math.round((z1 - z0) / spacing));
  const step = (z1 - z0) / n;
  return (
    <group>
      <mesh position={[(x0 + x1) / 2, y, (z0 + z1) / 2]} rotation-x={Math.PI / 2} material={plaster} receiveShadow castShadow>
        <planeGeometry args={[x1 - x0, z1 - z0]} />
      </mesh>
      {Array.from({ length: n - 1 }, (_, k) => (
        <mesh key={k} position={[(x0 + x1) / 2, y - 0.11, z0 + step * (k + 1)]} material={beam} castShadow receiveShadow>
          <boxGeometry args={[x1 - x0, 0.22, 0.2]} />
        </mesh>
      ))}
    </group>
  );
}

/** The painter's place: two worn shoe prints in a brass ring, set flush in the floor. */
export function Footprint({ at, yaw, brass }: { at: Vec2; yaw: number; brass: THREE.Material }) {
  const shoe = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, -0.12);
    s.bezierCurveTo(0.05, -0.12, 0.05, -0.02, 0.045, 0.04);
    s.bezierCurveTo(0.045, 0.12, -0.045, 0.12, -0.045, 0.04);
    s.bezierCurveTo(-0.05, -0.02, -0.05, -0.12, 0, -0.12);
    const g = new THREE.ShapeGeometry(s, 12);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  return (
    <group position={[at[0], 0.003, at[1]]} rotation-y={yaw}>
      {/* Toes point the way the painter looked (−z in this frame). */}
      <mesh geometry={shoe} material={brass} position={[-0.075, 0, 0]} rotation-y={0.08} receiveShadow />
      <mesh geometry={shoe} material={brass} position={[0.075, 0, 0.03]} rotation-y={-0.12} receiveShadow />
    </group>
  );
}

const gltfCache = new Map<string, Promise<THREE.Group>>();

/** A scanned CC0 prop (see scripts/fetch-assets.mjs), cloned per use; shows nothing until loaded. */
export function Prop({
  id,
  tint,
  edit,
  only,
  ...group
}: {
  id: string;
  /**
   * Some scans are sets of variants side by side (shrub_02_a … _d): keep the
   * one whose mesh name ends so, moved to stand at the origin.
   */
  only?: string;
  /** Multiplies every material's colour (e.g. to turn a grey glaze Delft blue). */
  tint?: THREE.ColorRepresentation;
  /** Last touches on each cloned material. */
  edit?: (m: THREE.MeshStandardMaterial) => void;
} & Omit<React.ComponentProps<'group'>, 'id'>) {
  const [scene, setScene] = useState<THREE.Object3D | null>(null);
  useEffect(() => {
    let alive = true;
    let p = gltfCache.get(id);
    if (!p) {
      p = loadGltf(`models/${id}.gltf.json`).then((g) => g.scene);
      gltfCache.set(id, p);
    }
    p.then(
      (src) => {
        if (!alive) return;
        const copy = src.clone(true);
        if (only) {
          const drop: THREE.Object3D[] = [];
          copy.traverse((o) => (o as THREE.Mesh).isMesh && !o.name.endsWith(only) && drop.push(o));
          drop.forEach((o) => o.removeFromParent());
          copy.updateMatrixWorld(true);
          const c = new THREE.Box3().setFromObject(copy).getCenter(new THREE.Vector3());
          copy.position.x -= c.x;
          copy.position.z -= c.z;
        }
        copy.traverse((o) => {
          if (!(o as THREE.Mesh).isMesh) return;
          const mesh = o as THREE.Mesh;
          mesh.castShadow = mesh.receiveShadow = true;
          const m = (mesh.material as THREE.MeshStandardMaterial).clone();
          if (tint) m.color.multiply(new THREE.Color(tint));
          edit?.(m);
          mesh.material = m;
        });
        setScene(copy);
      },
      (e) => console.warn(`[models] ${id}:`, e),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, only]);
  // Scanned models keep live light; in a light bake they only cast shadow (see bakeRole).
  return (
    <group userData={{ bake: 'occluder' }} {...group}>
      {scene && <primitive object={scene} />}
    </group>
  );
}

let areaLightsReady = false;
/**
 * Skylight through an opening: a soft area light filling the opening and
 * shining into the room, so walls and floor grow darker away from the
 * window as in Vermeer's rooms. In wall-local space (+Z into the room).
 */
export function WindowGlow({ o, intensity, color = '#f3ecdf' }: { o: Opening; intensity: number; color?: string }) {
  if (!areaLightsReady) {
    RectAreaLightUniformsLib.init();
    areaLightsReady = true;
  }
  const h = o.top - o.bottom;
  return <rectAreaLight position={[o.offset, o.bottom + h / 2, 0.02]} rotation-y={Math.PI} width={o.width} height={h} intensity={intensity} color={color} />;
}

/**
 * Behind a curtained frame (a room not yet rebuilt): the painting itself,
 * dim, glimpsed where the curtain is drawn aside.
 */
export function PaintingBehind({ id, o }: { id: string; o: Opening }) {
  const mat = useMemo(() => {
    const map = new THREE.TextureLoader().load(`paintings/${id}@full.jpg`);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map, roughness: 0.6, color: '#b8b0a0' });
  }, [id]);
  const h = o.top - o.bottom;
  return (
    <mesh position={[o.offset, o.bottom + h / 2, 0.005]} material={mat} receiveShadow>
      <planeGeometry args={[o.width, h]} />
    </mesh>
  );
}

/**
 * For the house's light bake only (nothing shows on the page): closes an
 * opening to the bake's sky with a black panel `depth` behind it and, if
 * given, lets in a softer light of its own through it, as a broad area lamp
 * facing into the room. In wall-local space (+Z into the room).
 */
export function BakePortal({ o, depth = 0.3, light }: { o: Opening; depth?: number; light?: { color: string; strength: number } }) {
  const hidden = useMemo(() => new THREE.MeshBasicMaterial({ color: '#000', visible: false }), []);
  const h = o.top - o.bottom;
  return (
    <group>
      <mesh position={[o.offset, o.bottom + h / 2, -depth]} material={hidden} userData={{ bake: 'occluder' }}>
        <planeGeometry args={[o.width + 0.4, h + 0.4]} />
      </mesh>
      {light && <object3D position={[o.offset, o.bottom + h / 2, 0.02]} userData={{ bakeArea: { width: o.width, height: h, color: light.color, strength: light.strength } }} />}
    </group>
  );
}

/** For the light bake only: tells Cycles the sky comes in through this window (a light portal), for a cleaner bake. Outside face, wall-local. */
export function SkyPortal({ o, depth }: { o: Opening; depth: number }) {
  const h = o.top - o.bottom;
  return <object3D position={[o.offset, o.bottom + h / 2, -depth - 0.05]} userData={{ bakeArea: { width: o.width + 0.1, height: h + 0.1, color: '#ffffff', strength: 0, portal: true } }} />;
}
