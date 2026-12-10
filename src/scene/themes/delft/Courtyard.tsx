import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { COURTYARD } from '../../../content/rooms/figurative';
import { useMuseum } from '../../../state/store';
import type { DelftMaterials } from './DelftHouse';
import type { BakeSettings } from '../../bake/exportBake';
import { useGroupBake } from '../../bake/useGroupBake';
import { Prop } from './parts';
import { KitModel } from '../../kit/KitModel';
import { weathered } from './weathering';
import { FacadeMesh, FacadePlane, NO_FACADE } from './facade';
import { brickBand, brickWall, dutchSky, PLASTER_STAIN_TILE, plasterStains, treeCrown, vineLeaves, WALL_BRICK_TILE, weatheredPlanks, whiteStone, yellowPavers } from './textures';
import { scannedMaterial } from '../../../lib/scannedMaterial';

const C = COURTYARD;

/** A texture clone repeated so that one tile covers `tile` metres of a surface whose UVs are in metres. */
export function tiled(t: THREE.Texture, tile: number, rotate = 0): THREE.Texture {
  const c = t.clone();
  c.repeat.set(1 / tile, 1 / tile);
  c.rotation = rotate;
  c.needsUpdate = true;
  return c;
}

/** A plane w × h whose UVs run in metres, so tiled textures keep their true scale. */
export function MPlane({ w, h, ...props }: { w: number; h: number } & React.ComponentProps<'mesh'>) {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
    return g;
  }, [w, h]);
  return <mesh geometry={geo} {...props} />;
}

/** A flat shape (outline plus holes, metres) as geometry whose UVs are its own coordinates. */
export function shapeGeo(outline: [number, number][], holes: THREE.Path[] = []): THREE.ShapeGeometry {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  s.holes = holes;
  return new THREE.ShapeGeometry(s, 24);
}

/** An arched opening as a path: jambs from the floor to `spring`, a half-round head. */
export function archPath(x0: number, x1: number, spring: number): THREE.Path {
  const r = (x1 - x0) / 2;
  const p = new THREE.Path();
  p.moveTo(x0, 0);
  p.lineTo(x1, 0);
  p.lineTo(x1, spring);
  p.absarc((x0 + x1) / 2, spring, r, 0, Math.PI, false);
  p.lineTo(x0, 0);
  return p;
}

function buildMats() {
  const yellow = brickWall('yellow');
  const red = brickWall('red');
  const planks = weatheredPlanks();
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
  const leaves = new THREE.MeshStandardMaterial({ map: vineLeaves(), color: '#b4cdd0', alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 });
  return {
    yellow: weathered(std({ map: tiled(yellow, WALL_BRICK_TILE) }), { seed: 5, grime: 0.32, streaks: 0.14 }),
    red: std({ map: tiled(red, WALL_BRICK_TILE) }),
    crown: new THREE.MeshStandardMaterial({ map: treeCrown(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 }),
    // Leaves flat to a sunny wall: lit from the front, so no dark undersides.
    wallLeaf: new THREE.MeshStandardMaterial({ map: treeCrown(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, color: '#c9d6a6', emissive: '#1d2612' }),
    pavers: std({ map: tiled(yellowPavers(), 0.9), roughness: 0.85 }),
    flags: std({ map: tiled(yellowPavers(), 1.4), color: '#d8cdb8', roughness: 0.8 }),
    planks: std({ map: tiled(planks, 1.2) }),
    plankDark: std({ map: tiled(planks, 1.2), color: '#a08b70' }),
    whitewash: scannedMaterial('painted_plaster_wall', { uvTile: 1, color: '#d6c9ad', useColorMap: false, normalScale: 1.3 }, { color: '#d6c9ad' }),
    vault: (() => {
      const v = scannedMaterial('painted_plaster_wall', { uvTile: 1, color: '#cfc2a6', useColorMap: false, normalScale: 1.3 }, { color: '#cfc2a6' });
      v.side = THREE.DoubleSide;
      return v;
    })(),
    yellowPlaster: weathered(std({ map: tiled(plasterStains(1.6), PLASTER_STAIN_TILE * 0.8), color: '#e3c47e', roughness: 0.95 }), { seed: 6, grime: 0.38, streaks: 0.22, mottle: 0.26, bloom: 0.1 }),
    whiteStone: std({ map: whiteStone(), color: '#e2dccd', roughness: 0.7 }),
    redBrick: std({ map: brickBand(), color: '#d2a898', roughness: 0.85 }),
    redBrickShape: std({ map: tiled(brickBand(), 0.26), color: '#d2a898', roughness: 0.85 }),
    shutter: std({ color: '#a3301d', roughness: 0.55 }),
    sill: std({ color: '#a89c86', roughness: 0.85 }),
    greenShutter: std({ color: '#5f7357', roughness: 0.6 }),
    greyStone: std({ map: whiteStone(), color: '#b09c7e', roughness: 0.85 }),
    pole: std({ color: '#7a6248', roughness: 0.9 }),
    darkGlass: std({ color: '#2a2e30', roughness: 0.2, metalness: 0.3 }),
    lead: std({ color: '#55585a', roughness: 0.55, metalness: 0.5 }),
    soil: std({ color: '#4a3b2a', roughness: 1 }),
    cabbage: std({ color: '#7f9a68', roughness: 0.8, flatShading: true }),
    frameGlass: std({ color: '#b8c4c2', roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.45 }),
    pewter: new THREE.MeshStandardMaterial({ color: '#b9b6ad', metalness: 0.8, roughness: 0.35 }),
    tablet: new THREE.MeshStandardMaterial({ map: tabletInscription(), color: '#cfc6b0', roughness: 0.8 }),
    leaves,
    sky: new THREE.MeshBasicMaterial({ map: dutchSky(), side: THREE.BackSide, fog: false, depthWrite: false }),
  };
}

type Mats = ReturnType<typeof buildMats>;

/** Age on the passage's whitewash and vault (their colour maps are not the scan's: it is used for relief only). */
function weather(mats: Mats) {
  for (const mat of [mats.whitewash, mats.vault]) {
    mat.map = tiled(plasterStains(1.4), PLASTER_STAIN_TILE * 0.8);
    mat.needsUpdate = true;
  }
  return mats;
}

/**
 * De Hooch's courtyard, rebuilt behind the hall's north frame: the yellow
 * brick house with its red-and-white archway and the passage through to a
 * bright garden, the plank shed two steps up on the right under a pergola
 * of poles and vine, the crumbling garden wall, the crate, the bucket and
 * the broom just put down. The women have gone in; a dish waits on the step.
 * Room-local coordinates; see COURTYARD in the room's plan.
 */
/** The layer of everything that casts a shadow in the courtyard's sun (and nothing of the house's hall does). */
export const COURTYARD_SHADOW_LAYER = 6;

/** ?nokit: the page's own simple parts only (scripts/export-kit.mjs lays the kit out from them). */
const NO_KIT = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nokit');
const HIDDEN = { kit: { type: 'hidden' } };

/** The courtyard's light bake (its settings come from DelftHouse, which knows the room's turn). */
export const COURTYARD_BAKE = 'figurative-courtyard';

export function Courtyard({ m, bake, gain }: { m: DelftMaterials; bake: BakeSettings; gain: number }) {
  const mats = useMemo(() => weather(buildMats()), []);
  // The Blender kit's material names (scripts/blender/kit.py) → this courtyard's materials.
  const kitMaterial = useMemo(() => {
    const flat = (color: string, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
    const map: Record<string, THREE.Material> = {
      stone: (() => {
        const m = mats.whiteStone.clone();
        m.color.set('#d6cbb4');
        return m;
      })(),
      frameWood: flat('#e6e0d2'),
      glass: mats.darkGlass,
      iron: new THREE.MeshStandardMaterial({ color: '#1e1b18', metalness: 0.6, roughness: 0.55 }),
      shutter: flat('#a3301d', 0.55),
      plankDark: mats.plankDark,
      darkWood: flat('#5a4636', 0.85),
      // The rubbed brick of the arch and quoins: its colour is in the kit's vertex colours, held down a little in the sun.
      brickSolid: new THREE.MeshStandardMaterial({ color: '#9c9c9c', roughness: 0.9 }),
    };
    return (name: string) => map[name];
  }, [mats]);
  // Mark the courtyard's meshes for its sun's shadows, again as the loaded models arrive.
  const root = useRef<THREE.Group>(null);
  useGroupBake(root, COURTYARD_BAKE, gain);
  useEffect(() => {
    const mark = () => root.current?.traverse((o) => o.layers.enable(COURTYARD_SHADOW_LAYER));
    mark();
    const timers = [1000, 3000, 8000, 15000].map((t) => setTimeout(mark, t));
    return () => timers.forEach(clearTimeout);
  }, []);

  const f = C.front;
  const a = C.arch;
  const geo = useMemo(() => {
    const r = (a.x1 - a.x0) / 2;
    // The house front with its archway; the hall's own back wall with the frame opening.
    const frontShape = new THREE.Shape([new THREE.Vector2(f.x0, 0), new THREE.Vector2(a.x0, 0)]);
    frontShape.lineTo(a.x0, a.spring);
    frontShape.absarc((a.x0 + a.x1) / 2, a.spring, r, Math.PI, 0, true);
    frontShape.lineTo(a.x1, 0);
    frontShape.lineTo(f.x1, 0);
    frontShape.lineTo(f.x1, f.height);
    frontShape.lineTo(f.x0, f.height);
    frontShape.lineTo(f.x0, 0);
    // The window high on the left of the front.
    frontShape.holes.push(new THREE.Path([new THREE.Vector2(-3.35, 3.4), new THREE.Vector2(-2.55, 3.4), new THREE.Vector2(-2.55, 5.0), new THREE.Vector2(-3.35, 5.0)]));
    const frontGeo = new THREE.ShapeGeometry(frontShape, 24);
    const hw = C.frame.width / 2;
    // Drawn facing −z (turned half round), so its x runs mirrored.
    const hallBack = new THREE.Shape([
      new THREE.Vector2(-C.wallX, 0),
      new THREE.Vector2(-hw, 0),
      new THREE.Vector2(-hw, C.frame.height),
      new THREE.Vector2(hw, C.frame.height),
      new THREE.Vector2(hw, 0),
      new THREE.Vector2(3.9, 0),
      new THREE.Vector2(3.9, 6),
      new THREE.Vector2(-C.wallX, 6),
    ]);
    // The far end of the passage: a plastered wall with a smaller arch, and the garden's back wall with a doorway.
    const g = C.garden;
    const endWall = new THREE.Shape([new THREE.Vector2(a.x0 - 0.3, 0), new THREE.Vector2(a.x0 + 0.12, 0)]);
    endWall.lineTo(a.x0 + 0.12, 2.3);
    endWall.absarc((a.x0 + a.x1) / 2, 2.3, (a.x1 - a.x0) / 2 - 0.12, Math.PI, 0, true);
    endWall.lineTo(a.x1 - 0.12, 0);
    endWall.lineTo(a.x1 + 0.3, 0);
    endWall.lineTo(a.x1 + 0.3, 3.4);
    endWall.lineTo(a.x0 - 0.3, 3.4);
    endWall.lineTo(a.x0 - 0.3, 0);
    // The garden's back wall: low brick, rising to a shaped gate pier over the arched door.
    const back = shapeGeo(
      [
        [g.x0, 0],
        [g.x1, 0],
        [g.x1, g.wall],
        [-0.45, g.wall],
        [-0.45, 2.75],
        [-1.1, 3.05],
        [-1.75, 2.75],
        [-1.75, g.wall],
        [g.x0, g.wall],
      ],
      [archPath(-1.45, -0.75, 1.9)],
    );
    // The limewash on the garden wall: its top edge wanders and flakes.
    const lime: [number, number][] = [[-2.45, 0], [2.45, 0]];
    for (let i = 0; i <= 60; i++) {
      const u = 2.45 - (i / 60) * 4.9;
      lime.push([u, 2.1 + Math.sin(i * 0.23) * 0.22 + Math.sin(i * 0.71 + 1) * 0.07 + Math.sin(i * 1.9) * 0.025]);
    }
    return { lime: shapeGeo(lime), front: frontGeo, hallBack: new THREE.ShapeGeometry(hallBack), endWall: new THREE.ShapeGeometry(endWall, 24), back };
  }, [f, a]);

  // The sky shows only while the visitor is in the house: from the lobby or the gang it would show through nothing.
  const sky = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const s = useMuseum.getState();
    if (sky.current) sky.current.visible = s.insideRoom && s.currentRoomId === 'figurative';
  });

  const passageLen = f.z - C.passageEnd;
  const shedDepth = C.shed.stepsZ - 0.36 - C.shed.back;
  return (
    <group ref={root} userData={{ bakeId: COURTYARD_BAKE, bakeSettings: bake, kitRoot: 'courtyard' }}>
      {/* Arch, quoins, windows, doors, shutter and shed boards modelled in Blender (scripts/blender/kit.py); the simple parts stand in until it loads. */}
      {!NO_KIT && <KitModel url="models/courtyard-kit/kit.gltf.json" root={root} material={kitMaterial} />}
      {/* The side of the next house, closing the gap west of the courtyard between the hall and the arch house. */}
      <FacadePlane tag={{ id: 'court-west', tone: 'yellow', base: 0, seed: 51 }} fallback={mats.yellow} w={C.houseZ - f.z} h={f.height} position={[f.x0, f.height / 2, (C.houseZ + f.z) / 2]} rotation-y={Math.PI / 2} receiveShadow />
      <group userData={{ bake: 'occluder' }}>
        {/* Its cornice, carried round from the arch house; a lead downpipe in the corner with its shoe over a drain stone. */}
        <mesh position={[f.x0 + 0.1, f.height + 0.08, (C.houseZ + f.z) / 2]} material={mats.whiteStone} castShadow>
          <boxGeometry args={[0.22, 0.16, C.houseZ - f.z]} />
        </mesh>
        <mesh position={[f.x0 + 0.09, f.height / 2, f.z + 0.12]} material={mats.lead} castShadow>
          <cylinderGeometry args={[0.045, 0.045, f.height, 10]} />
        </mesh>
        <mesh position={[f.x0 + 0.2, 0.08, f.z + 0.12]} rotation-z={-0.9} material={mats.lead} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 0.28, 10]} />
        </mesh>
        <mesh position={[f.x0 + 0.38, 0.015, f.z + 0.12]} material={mats.greyStone} receiveShadow>
          <boxGeometry args={[0.3, 0.03, 0.26]} />
        </mesh>
      </group>
      {/* Left in the corner: a stool, a basket of washing, a pail. */}
      <Prop id="wooden_stool_02" position={[f.x0 + 0.45, 0, 0.35]} rotation-y={0.5} />
      <Prop id="wicker_basket_01" position={[f.x0 + 0.55, 0, -0.2]} rotation-y={1.1} scale={0.9} />
      <Prop id="wooden_bucket_01" position={[f.x0 + 0.95, 0, 0.6]} rotation-y={2.2} scale={0.85} />
      {/* The painted sky stays out of the bake: the bake has a sky of its own. */}
      <mesh ref={sky} position={[0, -2, -2]} material={mats.sky} renderOrder={-10} userData={{ bake: 'skip' }}>
        <sphereGeometry args={[34, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2 + 0.1]} />
      </mesh>

      {/* Paving: the courtyard, under the shed, through the passage and in the garden beyond. */}
      <MPlane w={6.4} h={4.9} rotation-x={-Math.PI / 2} position={[-0.75, 0.002, -1.6]} material={mats.pavers} receiveShadow />
      <MPlane w={a.x1 - a.x0} h={passageLen} rotation-x={-Math.PI / 2} position={[(a.x0 + a.x1) / 2, 0.003, f.z - passageLen / 2]} material={mats.flags} receiveShadow />

      {/* The hall's back wall seen from the courtyard: yellow brick round the frame. It casts no shadow, so the sun reaches the paving. */}
      <FacadeMesh tag={{ id: 'court-hallback', tone: 'yellow', base: 0, seed: 52 }} geometry={geo.hallBack} fallback={mats.yellow} position-z={C.houseZ} rotation-y={Math.PI} receiveShadow />
      {/* The opening's reveal through the wall's thickness. */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[(s * C.frame.width) / 2, C.frame.height / 2, (C.houseZ + 1) / 2]} rotation-y={(-s * Math.PI) / 2} material={m.plaster}>
          <planeGeometry args={[1 - C.houseZ, C.frame.height]} />
        </mesh>
      ))}
      <mesh position={[0, C.frame.height, (C.houseZ + 1) / 2]} rotation-x={Math.PI / 2} material={m.plaster}>
        <planeGeometry args={[C.frame.width, 1 - C.houseZ]} />
      </mesh>

      <ArchHouse geo={geo} mats={mats} passageLen={passageLen} />
      <Shed mats={mats} depth={shedDepth} />

      {/* The garden wall on the right: red brick, limewashed to shoulder height with a ragged edge, a coping on top. */}
      <FacadePlane tag={{ id: 'court-garden-wall', tone: 'warm', base: 0, socle: 2.1, seed: 55 }} fallback={mats.red} w={4.9} h={4.2} position={[C.wallX, 2.1, -1.6]} rotation-y={-Math.PI / 2} castShadow receiveShadow />
      <mesh visible={NO_FACADE} geometry={geo.lime} position={[C.wallX - 0.01, 0, -1.6]} rotation-y={-Math.PI / 2} material={mats.whitewash} receiveShadow />
      <mesh position={[C.wallX + 0.12, 4.25, -1.6]} material={mats.red} castShadow>
        <boxGeometry args={[0.3, 0.1, 4.9]} />
      </mesh>
      {/* Beyond it, the crown of a tree. */}
      {[
        [2.5, 5.0, -2.0, 3.4],
        [2.9, 5.8, -3.0, 3.6],
        [2.2, 6.2, -1.2, 2.8],
        [3.4, 5.2, -3.8, 3.8],
        [1.9, 5.6, -3.4, 2.6],
        [2.7, 6.8, -2.4, 3.0],
      ].map(([x, y, z, s], i) => (
        <mesh key={i} position={[x, y, z]} rotation-y={-1.2 + i * 0.5} material={mats.crown}>
          <planeGeometry args={[s, s * 0.8]} />
        </mesh>
      ))}

      {/* The crate against the wall, the pole leaning from it up to the pergola. */}
      <Crate mats={mats} />
      <Pole from={[1.02, 0, -1.05]} to={[0.6, 3.75, -1.35]} r={0.04} material={mats.pole} />
      <Pergola mats={mats} />

      {/* The planted bed by the wall: soil and low leaves. */}
      <mesh position={[(C.bed.x0 + C.bed.x1) / 2, 0.05, (C.bed.z0 + C.bed.z1) / 2]} material={mats.soil} receiveShadow>
        <boxGeometry args={[C.bed.x1 - C.bed.x0, 0.1, C.bed.z1 - C.bed.z0]} />
      </mesh>
      {Array.from({ length: 7 }, (_, i) => (
        <mesh
          key={i}
          position={[C.bed.x0 + 0.3 + (i % 2) * 0.2, 0.28, C.bed.z1 - 0.2 - i * 0.2]}
          rotation={[-0.3, i * 0.9, 0]}
          material={mats.leaves}
          castShadow
        >
          <planeGeometry args={[0.55, 0.45]} />
        </mesh>
      ))}

      {/* What was left: the bucket by the bed, the broom dropped across the paving, a dish on the step. */}
      <Prop id="wooden_bucket_02" position={[C.bucket.at[0], 0, C.bucket.at[1]]} rotation-y={0.6} scale={0.9} />
      {/* Bristles toward the frame, handle toward the bucket, as in the picture's lower right. */}
      <group position={[0.37, 0.04, 0.77]} rotation-y={-2.9}>
        <group rotation-z={Math.PI / 2 - 0.03}>
          {/* Rolled on its handle so the bristle head lies flat on the stones. */}
          <Prop id="wooden_broom" rotation-y={Math.PI / 2} />
        </group>
      </group>
      <mesh position={[0.35, 0.31, C.shed.stepsZ - 0.27]} material={mats.pewter} castShadow receiveShadow>
        <cylinderGeometry args={[0.13, 0.1, 0.02, 24]} />
      </mesh>
    </group>
  );
}


/** The yellow brick house with its archway, quoins, shutter, tablet and window, and the passage through it. */
function ArchHouse({ geo, mats, passageLen }: { geo: { front: THREE.ShapeGeometry; endWall: THREE.ShapeGeometry; back: THREE.ShapeGeometry }; mats: Mats; passageLen: number }) {
  const f = C.front;
  const a = C.arch;
  const cx = (a.x0 + a.x1) / 2;
  const r = (a.x1 - a.x0) / 2;
  const voussoirs = useMemo(() => {
    const n = 13;
    const out: { geo: THREE.ShapeGeometry; red: boolean }[] = [];
    for (let i = 0; i < n; i++) {
      const t0 = Math.PI - (i / n) * Math.PI;
      const t1 = Math.PI - ((i + 1) / n) * Math.PI;
      const r0 = r;
      const r1 = r + 0.3;
      const s = new THREE.Shape();
      s.moveTo(cx + Math.cos(t0) * r0, a.spring + Math.sin(t0) * r0);
      s.lineTo(cx + Math.cos(t0) * r1, a.spring + Math.sin(t0) * r1);
      s.absarc(cx, a.spring, r1, t0, t1, true);
      s.lineTo(cx + Math.cos(t1) * r0, a.spring + Math.sin(t1) * r0);
      s.absarc(cx, a.spring, r0, t1, t0, false);
      out.push({ geo: new THREE.ShapeGeometry(s, 4), red: i % 2 === 0 });
    }
    return out;
  }, [cx, r, a.spring]);
  // Alternating red brick and white stone blocks: down both jambs of the arch, and up the house's right-hand corner.
  // Bands of red brick (four courses) between single white stones, as down de Hooch's archway.
  const blocks = (x: number, w: number, top: number, start: boolean) => {
    const out: { x: number; y: number; w: number; h: number; red: boolean }[] = [];
    let y = 0;
    let red = start;
    while (y < top - 0.05) {
      const h = Math.min(red ? 0.26 : 0.14, top - y);
      out.push({ x: red ? x : x + (w * 0.15) * Math.sign(x - (C.arch.x0 + C.arch.x1) / 2), y: y + h / 2, w: w, h, red });
      y += h;
      red = !red;
    }
    return out;
  };
  // The right jamb is the house's corner, so the quoins up the corner serve for it.
  const jambs = [...blocks(a.x0 - 0.17, 0.32, a.spring, true), ...blocks(f.x1 - 0.17, 0.34, f.height, true)];
  return (
    <group>
      <FacadeMesh tag={{ id: 'court-front', tone: 'yellow', base: 0, seed: 53 }} geometry={geo.front} fallback={mats.yellow} position-z={f.z} castShadow receiveShadow />
      <group position-z={f.z} userData={{ kit: { type: 'voussoirs', cx, spring: a.spring, r0: r, r1: r + 0.26, n: 17 } }}>
        {voussoirs.map((v, i) => (
          <mesh key={i} geometry={v.geo} material={v.red ? mats.redBrickShape : mats.whiteStone} position-z={0.025} castShadow receiveShadow />
        ))}
      </group>
      <group position-z={f.z} userData={{ kit: { type: 'quoins', blocks: jambs } }}>
        {jambs.map((b, i) => (
          <mesh key={i} position={[b.x, b.y, 0.008]} material={b.red ? mats.redBrick : mats.whiteStone} castShadow receiveShadow>
            <boxGeometry args={[b.w, b.h - 0.008, 0.024]} />
          </mesh>
        ))}
      </group>
      {/* A stone sill at the arch, and a little date stone low on the right jamb. */}
      <mesh position={[cx, 0.03, f.z - 0.05]} material={mats.greyStone} receiveShadow>
        <boxGeometry args={[a.x1 - a.x0 + 0.1, 0.06, 0.36]} />
      </mesh>
      {/* The arch's soffit and the passage: whitewashed walls and vault, flagstones, a door ajar on the right. */}
      {[a.x0, a.x1].map((x, i) => (
        <MPlane w={passageLen} h={3.2} key={x} position={[x, 1.6, f.z - passageLen / 2]} rotation-y={i === 0 ? Math.PI / 2 : -Math.PI / 2} material={mats.whitewash} receiveShadow />
      ))}
      {/* The barrel vault over the passage, seen from below. */}
      <mesh position={[cx, a.spring, f.z - passageLen / 2]} rotation-x={Math.PI / 2} material={mats.vault} receiveShadow>
        <cylinderGeometry args={[r, r, passageLen, 20, 1, true, Math.PI / 2, Math.PI]} />
      </mesh>
      <mesh position={[a.x1 - 0.03, 1.05, f.z - 1.6]} rotation-y={-Math.PI / 2 + 0.5} material={mats.plankDark} castShadow>
        <boxGeometry args={[0.85, 2.1, 0.05]} />
      </mesh>
      {/* A dark doorway on the left, half way along. */}
      <MPlane w={0.8} h={2.1} position={[a.x0 + 0.01, 1.05, f.z - 2.2]} rotation-y={Math.PI / 2} material={mats.plankDark} />
      {/* The far end: a lower arch onto the garden, a picket gate across it. */}
      <mesh geometry={geo.endWall} material={mats.whitewash} position-z={C.passageEnd} receiveShadow castShadow />
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={i} position={[a.x0 + 0.2 + i * 0.12, 0.55, C.passageEnd - 0.25]} material={mats.whiteStone} castShadow>
          <boxGeometry args={[0.04, 1.1, 0.04]} />
        </mesh>
      ))}
      <mesh position={[cx, 0.95, C.passageEnd - 0.25]} material={mats.whiteStone} castShadow>
        <boxGeometry args={[a.x1 - a.x0 - 0.2, 0.05, 0.05]} />
      </mesh>
      {/* The garden beyond: a low brick wall round it, its arched gate at the back under a shaped pier. */}
      <FacadeMesh tag={{ id: 'court-garden-back', tone: 'red', base: 0, socle: 0.35, seed: 56 }} geometry={geo.back} fallback={mats.red} position-z={C.garden.z} receiveShadow castShadow />
      <mesh position={[-1.1, 0.95, C.garden.z - 0.05]} material={mats.plankDark} userData={HIDDEN}>
        <planeGeometry args={[0.7, 1.9]} />
      </mesh>
      <group position-z={C.garden.z - 0.07} userData={{ kit: { type: 'archDoor', z0: -1.45, z1: -0.75, spring: 1.9, keep: true } }} />
      <group position-z={C.garden.z} userData={{ kit: { type: 'voussoirs', cx: -1.1, spring: 1.9, r0: 0.35, r1: 0.55, n: 9, keep: true } }} />
      <GardenWalls mats={mats} />
      <KitchenGarden mats={mats} />

      {/* Over the garden's back wall: the house behind, its upper floor and roof, and a tree leaning over the left wall,
          so the garden opens onto the town instead of closing in a box. */}
      <GardenBeyond mats={mats} />

      {/* Green things: periwinkle in the bed by the wall, a clay pot on the crate, nettles at the garden's wall foot. */}
      <Prop id="periwinkle_plant" position={[(C.bed.x0 + C.bed.x1) / 2, 0.12, (C.bed.z0 + C.bed.z1) / 2]} rotation-y={Math.PI / 2} scale={0.95} />
      <Prop id="planter_pot_clay" position={[(C.crate.x0 + C.crate.x1) / 2 + 0.15, C.crate.height, (C.crate.z0 + C.crate.z1) / 2]} scale={0.9} />
      {/* The red shutter, swung open flat against the front left of the arch. */}
      <group position={[-1.95 - 0.25, 2.03 - 0.775, f.z + 0.07]} scale={[1, 1, -1]} userData={{ kit: { type: 'leafPanel', w: 0.5, h: 1.55, paint: 'shutter', hinge: 1, keep: true } }} />
      <group position={[-1.95, 2.03, f.z + 0.05]} userData={HIDDEN}>
        <mesh material={mats.shutter} castShadow receiveShadow>
          <boxGeometry args={[0.5, 1.55, 0.04]} />
        </mesh>
        {[-0.38, 0.38].map((y) => (
          <mesh key={y} position={[0, y, 0.022]} material={mats.shutter}>
            <boxGeometry args={[0.4, 0.6, 0.01]} />
          </mesh>
        ))}
        {[-0.6, 0.6].map((y) => (
          <mesh key={y} position={[0.12, y, 0.026]}>
            <boxGeometry args={[0.3, 0.03, 0.006]} />
            <meshStandardMaterial color="#2a2420" metalness={0.5} roughness={0.6} />
          </mesh>
        ))}
      </group>
      {/* The tablet over the arch, its gilt frame, and the stone oval above it. */}
      <group position={[cx, 3.62, f.z + 0.04]}>
        <mesh material={mats.tablet} castShadow>
          <boxGeometry args={[1.05, 0.56, 0.04]} />
        </mesh>
        <mesh position-z={-0.005}>
          <boxGeometry args={[1.16, 0.66, 0.03]} />
          <meshStandardMaterial color="#b18a3c" metalness={0.7} roughness={0.4} />
        </mesh>
      </group>
      <group position={[cx + 0.05, 4.4, f.z + 0.04]}>
        <mesh scale={[1, 1.25, 1]} material={mats.whiteStone} castShadow>
          <cylinderGeometry args={[0.32, 0.32, 0.06, 28]} />
        </mesh>
      </group>
      {/* The window high on the left: white frame, small dark panes. */}
      <group position-z={f.z} scale={[1, 1, -1]} userData={{ kit: { type: 'window', local: true, o: { z0: -3.35, z1: -2.55, y0: 3.4, y1: 5.0 }, split: null, shutter: null, transom: true, surround: false, keep: true } }} />
      <group position={[-2.95, 4.2, f.z + 0.02]} userData={HIDDEN}>
        <mesh material={mats.darkGlass} position-z={-0.08}>
          <planeGeometry args={[0.8, 1.6]} />
        </mesh>
        {[
          [0, 0.78, 0.86, 0.06],
          [0, -0.78, 0.86, 0.06],
          [-0.4, 0, 0.06, 1.62],
          [0.4, 0, 0.06, 1.62],
          [0, 0, 0.05, 1.6],
          [0, 0.2, 0.8, 0.05],
        ].map(([x, y, w, h], i) => (
          <mesh key={i} position={[x, y, 0]} material={mats.whiteStone} castShadow>
            <boxGeometry args={[w, h, 0.06]} />
          </mesh>
        ))}
      </group>
      {/* The house's side (the shed's left wall), its cornice and roof. */}
      <FacadePlane tag={{ id: 'court-side', tone: 'yellow', base: 0, seed: 54 }} fallback={mats.yellow} w={f.z - C.passageEnd} h={f.height} position={[f.x1, f.height / 2, (f.z + C.passageEnd) / 2]} rotation-y={Math.PI / 2} castShadow receiveShadow />
      <mesh position={[(f.x0 + f.x1) / 2, f.height + 0.08, f.z - 0.05]} material={mats.whiteStone} castShadow>
        <boxGeometry args={[f.x1 - f.x0 + 0.2, 0.16, 0.22]} />
      </mesh>
      <mesh position={[(f.x0 + f.x1) / 2, f.height + 0.9, (f.z + C.passageEnd) / 2]} rotation-x={0} castShadow>
        <boxGeometry args={[f.x1 - f.x0, 1.6, f.z - C.passageEnd]} />
        <meshStandardMaterial color="#5b3a2e" roughness={0.9} />
      </mesh>
      {/* Vine creeping over the front's top left. */}
      {[
        [-3.4, 5.4, 1.4],
        [-2.6, 5.9, 1.1],
        [-3.5, 4.4, 0.9],
      ].map(([x, y, s], i) => (
        <mesh key={i} position={[x, y, f.z + 0.08 + i * 0.01]} material={mats.leaves}>
          <planeGeometry args={[s, s * 0.9]} />
        </mesh>
      ))}
    </group>
  );
}

/** The plank shed on the right: two steps up, posts, a lean-to roof, an upper door swung open, a basket inside. */
function Shed({ mats, depth }: { mats: Mats; depth: number }) {
  const s = C.shed;
  const x0 = C.front.x1;
  const x1 = C.wallX;
  const front = s.stepsZ - 0.36;
  return (
    <group>
      {/* Steps: worn stone treads, the upper level with the shed floor. */}
      <mesh position={[(x0 + s.x1) / 2, 0.075, s.stepsZ - 0.09]} material={mats.greyStone} castShadow receiveShadow>
        <boxGeometry args={[s.x1 - x0, 0.15, 0.18]} />
      </mesh>
      <mesh position={[(x0 + s.x1) / 2, 0.15, s.stepsZ - 0.27]} material={mats.greyStone} castShadow receiveShadow>
        <boxGeometry args={[s.x1 - x0, 0.3, 0.18]} />
      </mesh>
      <mesh position={[(x0 + x1) / 2, s.floor / 2, front - depth / 2]} material={mats.plankDark} receiveShadow>
        <boxGeometry args={[x1 - x0, s.floor, depth]} />
      </mesh>
      {/* Back wall and roof. */}
      <MPlane w={x1 - x0} h={3.4} position={[(x0 + x1) / 2, 1.7, s.back]} material={mats.plankDark} userData={HIDDEN} receiveShadow castShadow />
      <group position={[x0, 0, s.back + 0.03]} scale={[1, 1, -1]} userData={{ kit: { type: 'boards', w: x1 - x0, h: 3.4, paint: 'plankDark', keep: true } }} />
      <mesh position={[(x0 + x1) / 2, s.roof + 0.2, front - depth / 2]} rotation-x={-0.18} material={mats.planks} castShadow receiveShadow>
        <boxGeometry args={[x1 - x0 + 0.1, 0.05, depth + 0.3]} />
      </mesh>
      {/* Posts and the head beam of the open front. */}
      {[x0 + 0.06, s.x1].map((x) => (
        <mesh key={x} position={[x, s.roof / 2, front]} material={mats.pole} castShadow>
          <boxGeometry args={[0.11, s.roof, 0.11]} />
        </mesh>
      ))}
      <mesh position={[(x0 + x1) / 2, s.roof, front]} material={mats.pole} castShadow>
        <boxGeometry args={[x1 - x0, 0.14, 0.12]} />
      </mesh>
      {/* Right of the opening, a board wall, and the upper half of its door swung out toward us. */}
      <mesh position={[(s.x1 + x1) / 2, 0.85, front]} material={mats.plankDark} userData={HIDDEN} castShadow receiveShadow>
        <boxGeometry args={[x1 - s.x1, 1.7, 0.04]} />
      </mesh>
      <group position={[s.x1, 0, front]} scale={[1, 1, -1]} userData={{ kit: { type: 'boards', w: x1 - s.x1, h: 1.7, paint: 'plankDark', keep: true } }} />
      <group position={[x1 - 0.05, 1.7, front]} rotation-y={-0.75}>
        <mesh position={[-0.42, 0.55, 0]} material={mats.planks} userData={HIDDEN} castShadow receiveShadow>
          <boxGeometry args={[0.8, 1.1, 0.04]} />
        </mesh>
        <group position={[-0.82, 0, 0]} scale={[1, 1, -1]} userData={{ kit: { type: 'leafPanel', w: 0.8, h: 1.1, paint: 'plankDark', hinge: 1, keep: true } }} />
      </group>
      {/* Inside, in the shade: a basket on the boards. */}
      <Prop id="wicker_basket_02" position={[0.2, s.floor, s.back + 0.5]} rotation-y={0.4} />
    </group>
  );
}

/** The open crate of boards against the garden wall. */
function Crate({ mats }: { mats: Mats }) {
  const c = C.crate;
  const w = c.x1 - c.x0;
  const d = c.z1 - c.z0;
  const cx = (c.x0 + c.x1) / 2;
  const cz = (c.z0 + c.z1) / 2;
  return (
    <group>
      {[
        [cx, c.height / 2, c.z1, w, c.height, 0.04],
        [cx, c.height / 2, c.z0, w, c.height, 0.04],
        [c.x0, c.height / 2, cz, 0.04, c.height, d],
      ].map(([x, y, z, sw, sh, sd], i) => (
        <mesh key={i} position={[x, y, z]} material={mats.planks} castShadow receiveShadow>
          <boxGeometry args={[sw, sh, sd]} />
        </mesh>
      ))}
      {/* A loose board leaning on its front. */}
      <mesh position={[cx + 0.2, 0.55, c.z1 + 0.12]} rotation={[0.2, 0, 0.1]} material={mats.planks} castShadow>
        <boxGeometry args={[0.9, 0.22, 0.03]} />
      </mesh>
    </group>
  );
}

/** A round pole between two points. */
function Pole({ from, to, r, material }: { from: [number, number, number]; to: [number, number, number]; r: number; material: THREE.Material }) {
  const { pos, quat, len } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = b.clone().sub(a);
    return {
      pos: a.clone().add(b).multiplyScalar(0.5),
      quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()),
      len: dir.length(),
    };
  }, [from, to]);
  return (
    <mesh position={pos} quaternion={quat} material={material} castShadow receiveShadow>
      <cylinderGeometry args={[r * 0.85, r, len, 8]} />
    </mesh>
  );
}

/** Poles laid across from the house to the garden wall above the shed, overgrown with vine. */
function Pergola({ mats }: { mats: Mats }) {
  const x0 = C.front.x1;
  const x1 = C.wallX + 0.1;
  return (
    <group>
      <Pole from={[x0, 3.55, -0.95]} to={[x1, 3.8, -1.05]} r={0.035} material={mats.pole} />
      <Pole from={[x0, 3.75, -2.0]} to={[x1, 3.95, -2.1]} r={0.035} material={mats.pole} />
      <Pole from={[0.6, 3.75, -0.7]} to={[0.75, 3.95, -2.9]} r={0.03} material={mats.pole} />
      <Pole from={[1.7, 3.85, -0.8]} to={[1.75, 4.0, -2.9]} r={0.03} material={mats.pole} />
      {Array.from({ length: 9 }, (_, i) => {
        const x = -0.2 + ((i * 0.618) % 1) * 2.5;
        const z = -0.9 - ((i * 0.381) % 1) * 1.9;
        const y = 3.7 + ((i * 0.27) % 1) * 0.35;
        const s = 0.6 + ((i * 0.73) % 1) * 0.6;
        return (
          <mesh key={i} position={[x, y, z]} rotation={[-Math.PI / 2 + (((i * 0.41) % 1) - 0.5) * 1.2, (((i * 0.29) % 1) - 0.5) * 0.8, i * 1.3]} material={mats.leaves} castShadow>
            <planeGeometry args={[s, s * 0.8]} />
          </mesh>
        );
      })}
      {/* Strands hanging down at the front. */}
      {[
        [0.0, 3.1, -0.9, 0.7],
        [0.7, 3.2, -0.92, 0.8],
        [1.5, 3.3, -0.98, 0.7],
      ].map(([x, y, z, s], i) => (
        <mesh key={i} position={[x, y, z]} material={mats.leaves}>
          <planeGeometry args={[s * 0.6, s]} />
        </mesh>
      ))}
    </group>
  );
}

let inscription: THREE.CanvasTexture | null = null;
/** The painted tablet over the arch: a few lines of Dutch in black on white, as in de Hooch's courtyard. */
function tabletInscription(): THREE.CanvasTexture {
  if (inscription) return inscription;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 272;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ece6d6';
  g.fillRect(0, 0, 512, 272);
  g.fillStyle = 'rgba(25,20,16,0.95)';
  g.font = 'bold italic 40px serif';
  g.textAlign = 'center';
  ['Dit is in sint hieronimus daelle', 'wildt u tot pacientie en lijdtsaemheijt', 'begeven, wij moeten eerst daelle', 'willen wij worden verheven', '1614'].forEach((line, i) => g.fillText(line, 256, 48 + i * 50));
  inscription = new THREE.CanvasTexture(c);
  inscription.colorSpace = THREE.SRGBColorSpace;
  return inscription;
}

/** The garden's two side walls, low and brick, a course of tiles along their tops, and the copings of the back wall. */
function GardenWalls({ mats }: { mats: Mats }) {
  const g = C.garden;
  const len = C.passageEnd - g.z;
  const zc = (C.passageEnd + g.z) / 2;
  return (
    <group>
      {[g.x0, g.x1].map((x, i) => (
        <FacadePlane key={x} tag={{ id: `court-garden-${i}`, tone: 'warm', base: 0, socle: 0.35, seed: 57 + i }} fallback={mats.red} w={len} h={g.wall} position={[x, g.wall / 2, zc]} rotation-y={i === 0 ? Math.PI / 2 : -Math.PI / 2} receiveShadow castShadow />
      ))}
      <group userData={{ bake: 'occluder' }}>
        {[g.x0, g.x1].map((x) => (
          <mesh key={x} position={[x, g.wall + 0.05, zc]} material={mats.redBrick} castShadow>
            <boxGeometry args={[0.28, 0.1, len]} />
          </mesh>
        ))}
        {[
          [g.x0, -1.75],
          [-0.45, g.x1],
        ].map(([a, b]) => (
          <mesh key={a} position={[(a + b) / 2, g.wall + 0.05, g.z]} material={mats.redBrick} castShadow>
            <boxGeometry args={[b - a, 0.1, 0.28]} />
          </mesh>
        ))}
        {/* The gate pier's stone cap. */}
        <mesh position={[-1.1, 3.1, g.z]} material={mats.whiteStone} castShadow>
          <boxGeometry args={[0.5, 0.12, 0.32]} />
        </mesh>
      </group>
    </group>
  );
}

/** A pear tree trained flat on the right-hand wall: a trunk, three tiers of arms either side, leaves along them. */
function Espalier({ mats, x, z }: { mats: Mats; x: number; z: number }) {
  const arms = [0.55, 1.05, 1.55];
  const leaves = useMemo(() => {
    const out: [number, number, number, number][] = [];
    let seed = 17;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const y of arms)
      for (const s of [-1, 1])
        for (let k = 0; k < 6; k++) out.push([y + (rnd() - 0.3) * 0.18, z + s * (0.2 + k * 0.24 + rnd() * 0.08), 0.28 + rnd() * 0.14, rnd() * 3]);
    return out;
  }, [z]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      <Pole from={[x, 0, z]} to={[x, 1.75, z + 0.05]} r={0.045} material={mats.pole} />
      {arms.map((y) =>
        [-1, 1].map((s) => <Pole key={`${y}${s}`} from={[x, y - 0.12, z]} to={[x, y, z + s * 1.55]} r={0.022} material={mats.pole} />),
      )}
      {leaves.map(([y, zz, sz, r], i) => (
        <mesh key={i} position={[x - 0.06, y, zz]} rotation={[r, -Math.PI / 2, 0]} material={mats.wallLeaf}>
          <planeGeometry args={[sz, sz * 0.8]} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * The kitchen garden as someone left it: a brick path from the passage to the
 * gate, beds either side edged in brick, a young apple tree, beans up their
 * poles, a pear trained on the sunny wall, linen drying on a line across, a
 * water butt, a spade stuck in the dug earth.
 */
function KitchenGarden({ mats }: { mats: Mats }) {
  const g = C.garden;
  const cabbageGeo = useMemo(() => {
    // A cabbage: a lumpy ball of overlapping leaves (a jittered icosphere, faceted).
    const geo = new THREE.IcosahedronGeometry(0.16, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const k = 1 + 0.18 * Math.sin(pos.getX(i) * 40 + pos.getZ(i) * 31) + 0.1 * Math.cos(pos.getY(i) * 47);
      pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k);
    }
    return geo.toNonIndexed();
  }, []);
  cabbageGeo.computeVertexNormals();
  const p0 = -1.65;
  const p1 = -0.6;
  const zc = (C.passageEnd + g.z) / 2;
  const len = C.passageEnd - g.z;
  const linen = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d9d1bf', roughness: 0.95, side: THREE.DoubleSide }), []);
  const lineGeo = useMemo(() => {
    // A sheet hanging from the line, sagging a little between pegs and stirred out of flat.
    const geo = new THREE.PlaneGeometry(1.1, 0.8, 12, 8);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = (0.4 - y) / 0.8;
      pos.setZ(i, Math.sin(x * 5.5) * 0.04 * t + t * t * 0.08);
      pos.setY(i, y - Math.cos((x / 1.1) * Math.PI) * 0.03);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);
  return (
    <group>
      {/* The path, and the dug beds either side. */}
      <MPlane w={p1 - p0} h={len} rotation-x={-Math.PI / 2} position={[(p0 + p1) / 2, 0.004, zc]} material={mats.pavers} receiveShadow />
      {[
        [g.x0, p0],
        [p1, g.x1],
      ].map(([a, b]) => (
        <group key={a}>
          <mesh position={[(a + b) / 2, 0.04, zc]} material={mats.soil} receiveShadow>
            <boxGeometry args={[b - a, 0.08, len]} />
          </mesh>
        </group>
      ))}
      {/* Brick edging along the path. */}
      {[p0, p1].map((x) => (
        <mesh key={x} position={[x, 0.07, zc]} material={mats.redBrick} castShadow receiveShadow>
          <boxGeometry args={[0.1, 0.14, len]} />
        </mesh>
      ))}
      {/* Low clipped box along the path's edges. */}
      {Array.from({ length: 6 }, (_, i) =>
        [p0 - 0.25, p1 + 0.25].map((x, k) => (
          <Prop key={`${i}-${k}`} id="shrub_02" only={['_a', '_b', '_c', '_d'][(i + k) % 4]} position={[x, 0.08, C.passageEnd - 0.6 - i * 0.9]} rotation-y={i * 1.7 + k * 2.4} scale={[0.4, 0.28, 0.4]} />
        )),
      )}
      {/* Fuller green in the beds: currant bushes, ferns in the shade of the left wall. */}
      <Prop id="shrub_02" only="_b" position={[-3.25, 0.08, -10.2]} rotation-y={0.6} scale={0.8} />
      <Prop id="shrub_02" only="_d" position={[1.2, 0.08, -7.4]} rotation-y={2.2} scale={0.7} />
      {[-6.0, -6.9, -9.6].map((z, i) => (
        <Prop key={z} id="fern_02" position={[-2.3 + (i % 2) * 0.3, 0.08, z]} rotation-y={i * 2.4} scale={0.8} />
      ))}
      {/* The left bed: a young apple tree, herbs and greens in rows. */}
      <Pole from={[-2.85, 0, -8.6]} to={[-2.8, 1.7, -8.5]} r={0.06} material={mats.pole} />
      <Pole from={[-2.8, 1.5, -8.5]} to={[-3.2, 2.2, -8.8]} r={0.035} material={mats.pole} />
      <Pole from={[-2.8, 1.6, -8.5]} to={[-2.3, 2.3, -8.2]} r={0.035} material={mats.pole} />
      {[
        [-2.8, 2.6, -8.5, 2.0, 0],
        [-3.2, 2.4, -8.9, 1.5, 1.2],
        [-2.4, 2.5, -8.1, 1.6, 2.3],
        [-2.9, 3.0, -8.4, 1.4, 0.7],
      ].map(([x, y, z, sz, r], i) => (
        <mesh key={i} position={[x, y, z]} rotation-y={r} material={mats.crown} castShadow>
          <planeGeometry args={[sz, sz * 0.85]} />
        </mesh>
      ))}
      {Array.from({ length: 4 }, (_, i) => (
        <Prop key={i} id={i % 2 ? 'periwinkle_plant' : 'fern_02'} position={[-3.3 + (i % 2) * 0.9, 0.08, -6.2 - i * 0.55]} rotation-y={i * 2.1} scale={i % 2 ? 0.9 : 0.45} />
      ))}
      <Prop id="grass_medium_01" position={[-3.4, 0.08, -10.3]} scale={0.6} />
      {/* The right bed: beans up a wigwam of poles, the pear on the wall, a spade left standing in the earth. */}
      {[0, 1, 2, 3].map((k) => {
        const a = (k / 4) * Math.PI * 2 + 0.4;
        return <Pole key={k} from={[0.55 + Math.cos(a) * 0.4, 0.08, -6.6 + Math.sin(a) * 0.4]} to={[0.55, 2.05, -6.6]} r={0.015} material={mats.pole} />;
      })}
      {[0.4, 0.8, 1.2, 1.55].map((y, i) => (
        <mesh key={y} position={[0.55, y, -6.6]} rotation-y={i * 1.3} material={mats.crown}>
          <planeGeometry args={[0.75 - y * 0.25, 0.5]} />
        </mesh>
      ))}
      <Espalier mats={mats} x={g.x1 - 0.08} z={-8.6} />
      <group position={[0.2, 0.08, -9.7]} rotation={[0.12, 0.6, 0.06]}>
        <Pole from={[0, -0.25, 0]} to={[0, 0.9, 0]} r={0.018} material={mats.pole} />
        <mesh position-y={-0.12} material={mats.lead}>
          <boxGeometry args={[0.18, 0.25, 0.015]} />
        </mesh>
      </group>
      <Prop id="periwinkle_plant" position={[1.2, 0.08, -10.5]} rotation-y={0.4} scale={0.9} />
      {/* Linen drying on a line along the left bed, from the passage's wall to a post by the apple tree. */}
      <Pole from={[-3.35, 1.9, -5.6]} to={[-3.35, 1.9, -9.6]} r={0.005} material={mats.lead} />
      <Pole from={[-3.35, 0, -9.6]} to={[-3.35, 1.98, -9.6]} r={0.035} material={mats.pole} />
      <mesh geometry={lineGeo} position={[-3.37, 1.52, -6.6]} rotation-y={Math.PI / 2} scale={[0.85, 0.9, 1]} material={linen} castShadow receiveShadow />
      <mesh geometry={lineGeo} position={[-3.37, 1.6, -7.7]} rotation-y={Math.PI / 2 + 0.06} scale={[0.5, 0.6, 1]} material={linen} castShadow receiveShadow />
      {/* Rows of cabbages in the left bed's sunny end; a cold frame, its glass propped open, in the right. */}
      {Array.from({ length: 10 }, (_, i) => (
        <mesh key={i} position={[-3.45 + (i % 2) * 0.55, 0.17, -9.2 - Math.floor(i / 2) * 0.38]} rotation-y={i * 1.3} scale={[1, 0.62, 1]} geometry={cabbageGeo} material={mats.cabbage} castShadow receiveShadow />
      ))}
      <group position={[0.85, 0.08, -10.35]}>
        {[
          [0, 0.12, 0.5, 1.3, 0.04, 0.24],
          [0, 0.12, -0.5, 1.3, 0.04, 0.24],
          [0.63, 0.12, 0, 0.04, 1.0, 0.24],
          [-0.63, 0.12, 0, 0.04, 1.0, 0.24],
        ].map(([x, y, z, w, d, h], i) => (
          <mesh key={i} position={[x, y, z]} material={mats.plankDark} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
          </mesh>
        ))}
        <mesh position={[0, 0.42, -0.25]} rotation-x={-0.9} material={mats.frameGlass}>
          <boxGeometry args={[1.25, 0.02, 0.98]} />
        </mesh>
        <mesh position={[0, 0.05, 0]} material={mats.cabbage}>
          <boxGeometry args={[1.2, 0.04, 0.95]} />
        </mesh>
      </group>
      {/* Clay pots stacked by the water butt. */}
      {[
        [g.x0 + 0.95, g.z + 0.85, 0],
        [g.x0 + 1.25, g.z + 0.7, 1],
        [g.x0 + 1.1, g.z + 0.78, 0.2],
      ].map(([x, z, k], i) => (
        <Prop key={i} id="planter_pot_clay" position={[x, 0.08 + (i === 2 ? 0.2 : 0), z]} rotation={[i === 2 ? 0.4 : 0, k * 2, 0]} scale={0.9} />
      ))}
      {/* The water butt in the back corner, a watering pail beside it. */}
      <group position={[g.x0 + 0.42, 0, g.z + 0.42]}>
        <mesh position-y={0.45} material={mats.plankDark} castShadow receiveShadow>
          <cylinderGeometry args={[0.32, 0.28, 0.9, 18]} />
        </mesh>
      </group>
      <Prop id="wooden_bucket_01" position={[g.x0 + 0.95, 0.08, g.z + 0.35]} rotation-y={1.4} scale={0.8} />
      {/* Pots set out on the wall's coping. */}
      <Prop id="planter_pot_clay" position={[0.6, g.wall + 0.1, g.z]} scale={0.6} />
      <Prop id="shrub_02" only="_c" position={[0.6, g.wall + 0.3, g.z]} scale={0.3} />
      <Prop id="planter_pot_clay" position={[-2.6, g.wall + 0.1, g.z]} scale={0.55} rotation-y={1} />
    </group>
  );
}

/**
 * Over the garden's low walls, the town: the back of a house across the far
 * lane, a gable to the right over the neighbours' gardens, trees in the gardens
 * either side.
 */
function GardenBeyond({ mats }: { mats: Mats }) {
  const g = C.garden;
  const z = g.z - 4.5;
  const x0 = g.x0 - 1.8;
  const x1 = g.x1 + 1.2;
  const eave = 6.0;
  const ridge = 9.0;
  const wins = [
    { x0: -3.6, x1: -2.8, y0: 1.2, y1: 2.4 },
    { x0: -0.2, x1: 0.6, y0: 1.2, y1: 2.4 },
    { x0: -3.6, x1: -2.8, y0: 3.8, y1: 5.0 },
    { x0: -1.7, x1: -0.9, y0: 3.8, y1: 5.0 },
    { x0: -0.2, x1: 0.6, y0: 3.8, y1: 5.0 },
    { x0: -1.6, x1: -1.0, y0: 6.6, y1: 7.6 },
  ];
  const geo = useMemo(
    () =>
      shapeGeo(
        [
          [x0, 0],
          [x1, 0],
          [x1, eave],
          [(x0 + x1) / 2, ridge],
          [x0, eave],
        ],
        wins.map((w) => new THREE.Path([new THREE.Vector2(w.x0, w.y0), new THREE.Vector2(w.x1, w.y0), new THREE.Vector2(w.x1, w.y1), new THREE.Vector2(w.x0, w.y1)])),
      ),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return (
    <group>
      <FacadeMesh tag={{ id: 'court-beyond', tone: 'warm', base: 0, seed: 58 }} geometry={geo} fallback={mats.red} position-z={z} receiveShadow />
      {wins.map((w, i) => (
        <group key={i}>
          <mesh position={[(w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, z - 0.08]} material={mats.darkGlass}>
            <planeGeometry args={[w.x1 - w.x0, w.y1 - w.y0]} />
          </mesh>
          {/* Shutters folded back beside it, as on the street. */}
          {i < 5 &&
            [-1, 1].map((sd) => (
              <mesh key={sd} position={[sd < 0 ? w.x0 - 0.24 : w.x1 + 0.24, w.y0 + (w.y1 - w.y0) * 0.33, z + 0.03]} material={i % 2 ? mats.shutter : mats.greenShutter} castShadow>
                <boxGeometry args={[(w.x1 - w.x0) / 2, (w.y1 - w.y0) * 0.6, 0.03]} />
              </mesh>
            ))}
          {[
            [(w.x0 + w.x1) / 2, w.y1 + 0.03, w.x1 - w.x0 + 0.12, 0.06],
            [(w.x0 + w.x1) / 2, w.y0 - 0.03, w.x1 - w.x0 + 0.16, 0.06],
            [w.x0 - 0.03, (w.y0 + w.y1) / 2, 0.06, w.y1 - w.y0],
            [w.x1 + 0.03, (w.y0 + w.y1) / 2, 0.06, w.y1 - w.y0],
            [(w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, 0.04, w.y1 - w.y0],
            [(w.x0 + w.x1) / 2, w.y0 + (w.y1 - w.y0) * 0.62, w.x1 - w.x0, 0.04],
          ].map(([x, y, sw, sh], k) => (
            <mesh key={k} position={[x, y, z + 0.02]} material={mats.sill}>
              <boxGeometry args={[sw, sh, 0.05]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Its roof, running back from the gable. */}
      {[-1, 1].map((side) => {
        const run = (x1 - x0) / 2 + 0.2;
        const len = Math.hypot(run, ridge - eave);
        return (
          <mesh key={side} position={[(x0 + x1) / 2 + (side * run) / 2, (eave + ridge) / 2, z - 3]} rotation={[0, 0, -side * Math.atan2(ridge - eave, run)]} material={mats.redBrickShape}>
            <boxGeometry args={[len, 0.08, 6]} />
          </mesh>
        );
      })}
      {/* Trees in the neighbours' gardens either side, their crowns over the walls. */}
      {[
        [g.x0 - 1.4, 3.4, g.z + 3.4, 3.4],
        [g.x0 - 2.2, 4.4, g.z + 2.2, 3.8],
        [g.x0 - 1.0, 4.8, g.z + 3.0, 2.8],
        [g.x0 - 1.8, 5.4, g.z + 4.0, 3.0],
        [g.x1 + 1.6, 3.2, g.z + 1.6, 3.2],
        [g.x1 + 2.3, 4.2, g.z + 0.6, 3.6],
        [g.x1 + 1.2, 4.6, g.z + 1.0, 2.6],
      ].map(([x, y, zz, sz], i) => (
        <mesh key={i} position={[x, y, zz]} rotation-y={0.9 + i * 0.6} material={mats.crown}>
          <planeGeometry args={[sz, sz * 0.85]} />
        </mesh>
      ))}
      {[
        [g.x0 - 1.6, g.z + 3.2],
        [g.x1 + 1.8, g.z + 1.2],
      ].map(([x, zz]) => (
        <Pole key={x} from={[x, 0, zz]} to={[x + 0.1, 3.2, zz]} r={0.11} material={mats.pole} />
      ))}
      {/* A house end to the right, its gable over the neighbours' gardens. */}
      <mesh position={[g.x1 + 4.5, 3.2, g.z + 1.5]} rotation-y={-Math.PI / 2} material={mats.red} receiveShadow>
        <planeGeometry args={[6, 6.4]} />
      </mesh>
    </group>
  );
}
