import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { useMuseum } from '../../../state/store';
import * as THREE from 'three';
import { STREET } from '../../../content/rooms/figurative';
import { box, GABLE, HOUSE, NICHE, paintingToFacade, YARD, type Opening } from './streetPlan';
import { scannedMaterial } from '../../../lib/scannedMaterial';
import { archPath, MPlane, shapeGeo, tiled } from './Courtyard';
import type { DelftMaterials } from './DelftHouse';
import { PictureFrameDoor, Prop } from './parts';
import { KitModel } from '../../kit/KitModel';
import type { BakeSettings } from '../../bake/exportBake';
import { useGroupBake } from '../../bake/useGroupBake';
import { weathered } from './weathering';
import { FacadeMesh, NO_FACADE } from './facade';
import { brickWall, cobbles, vermeerSky, glassTint, leadCames, vineLeaves, WALL_BRICK_TILE, weatheredPlanks, whiteStone, yellowPavers } from './textures';

/** ?nokit: the page's own simple parts only (scripts/export-kit.mjs lays the kit out from them). */
const NO_KIT = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nokit');

const S = STREET;
const F = S.facadeX;
const G = S.groundY;
const P = paintingToFacade;
const Z = (u: number) => P(u, 0)[0];
const Y = (v: number) => P(0, v)[1];

/**
 * The layer of everything that casts a shadow in the street's sun: the whole
 * house (DelftHouse marks it), so its ceiling and walls keep that light out of
 * the hall and the courtyard, which lie within its cone.
 */
export const STREET_SHADOW_LAYER = 7;


function buildMats() {
  const mats = materials();
  // Named after their keys: the Blender kit's materials carry the same names (see KitModel).
  for (const [k, m] of Object.entries(mats)) m.name = k;
  return mats;
}

function materials() {
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
  const planks = weatheredPlanks();
  return {
    // Vermeer's brick is a warm orange-brown, not crimson: the red texture warmed and softened.
    // The other house fronts and the side walls: a seamless tile of brick modelled in Blender (scripts/blender/brick_tile.py).
    // Each house front its own tone, all aged (weathering.ts) so the one tile never reads as wallpaper.
    brick: weathered(std({ ...brickTile(), color: '#ffffff' }), { seed: 1, ground: G, mottle: 0.4 }),
    brickDark: weathered(std({ ...brickTile(), color: '#d2b9a8' }), { seed: 2, ground: G, mottle: 0.4 }),
    brickWarm: weathered(std({ ...brickTile(), color: '#f0cdb2' }), { seed: 3, ground: G, mottle: 0.24 }),
    brickCool: weathered(std({ ...brickTile(), color: '#c9b6ae' }), { seed: 4, ground: G, bloom: 0.26, mottle: 0.4 }),
    water: new THREE.MeshStandardMaterial({ color: '#3a4636', roughness: 0.1, metalness: 0.5 }),
    oak: std({ map: tiled(planks, 1.2), color: '#8a6a4a', roughness: 0.7 }),
    limewash: scannedMaterial('painted_plaster_wall', { uvTile: 1, color: '#efebe0', useColorMap: false, normalScale: 1.4 }, { color: '#efebe0' }),
    yellowBrick: std({ map: tiled(brickWall('yellow'), WALL_BRICK_TILE), color: '#e8dccb' }),
    stone: std({ map: whiteStone(), color: '#b3ab9c', roughness: 0.8 }),
    blueStone: std({ map: whiteStone(), color: '#686d72', roughness: 0.7 }),
    cobbles: std({ map: tiled(cobbles(), 1.2), color: '#e4dccd', roughness: 0.95 }),
    gutter: std({ map: tiled(yellowPavers(), 0.5), color: '#b3a68d', roughness: 0.9 }),
    sidewalk: std({ map: tiled(whiteStone(), 0.6), color: '#a9a294', roughness: 0.85 }),
    green: std({ color: '#8d9a84', roughness: 0.8 }),
    pale: std({ map: tiled(planks, 1.2), color: '#bdb397', roughness: 0.75 }),
    red: std({ color: '#b5422a', roughness: 0.7 }),
    greyWood: std({ map: tiled(planks, 1.2), color: '#a9a59c' }),
    darkWood: std({ map: tiled(planks, 1.2), color: '#5c5248' }),
    frameWood: std({ color: '#d9d3c4', roughness: 0.8 }),
    glass: std({ map: glassTint(), color: '#6c7678', roughness: 0.12, metalness: 0.35 }),
    cames: new THREE.MeshBasicMaterial({ map: leadCames(), color: '#a9a69e', alphaTest: 0.5 }),
    interior: std({ color: '#2b2520', roughness: 1, side: THREE.BackSide }),
    roof: std({ map: tiled(brickWall('red'), 0.45, Math.PI / 2), color: '#9a6a58', roughness: 0.85 }),
    tile: std({ color: '#b0533a', roughness: 0.8 }),
    iron: std({ color: '#1e1b18', metalness: 0.6, roughness: 0.55 }),
    // Vermeer's ivy is blue-green and dark (its yellow glaze has faded): the leaf texture cooled and deepened.
    ivy: new THREE.MeshStandardMaterial({ map: vineLeaves(), color: '#93c0e6', alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 }),
    facade: facadeMaterial(),
    hazeBrick: std({ ...brickTile(), color: '#e6d6cc', emissive: '#2a1f1b' }),
    hazeRoof: std({ map: tiled(brickWall('red'), 0.45, Math.PI / 2), color: '#dcbcae', emissive: '#2e2420', roughness: 0.85, side: THREE.DoubleSide }),
  };
}
type Mats = ReturnType<typeof materials>;

/** Size of one repeat of the Blender brick tile, metres (public/models/brick-tile/meta.json). */
const BRICK_TILE = { w: 2.01, h: 1.76 };
let brickTileMaps: { map: THREE.Texture; normalMap: THREE.Texture; aoMap: THREE.Texture } | null = null;
/** The brick tile's maps, scaled for walls whose UVs run in metres (shared by every brick material). */
function brickTile() {
  if (!brickTileMaps) {
    const loader = new THREE.TextureLoader();
    const load = (file: string, srgb: boolean) => {
      const t = loader.load(`models/brick-tile/${file}`);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1 / BRICK_TILE.w, 1 / BRICK_TILE.h);
      t.anisotropy = 8;
      t.channel = 0;
      return t;
    };
    brickTileMaps = { map: load('albedo.jpg', true), normalMap: load('normal.jpg', false), aoMap: load('ao.jpg', false) };
  }
  return { ...brickTileMaps, aoMapIntensity: 0.85 };
}

/**
 * The main house front's textures, baked in Blender from a brick-by-brick model
 * (scripts/blender/street_facade.py). They cover the front's bounding rectangle;
 * the wall's UVs run in metres (room z, y), so each map is scaled onto it.
 */
function facadeMaterial(): THREE.MeshStandardMaterial {
  const pts = GABLE.map(([u, v]) => P(u, v));
  const z0 = Math.min(...pts.map((p) => p[0]));
  const z1 = Math.max(...pts.map((p) => p[0]));
  const y0 = G;
  const y1 = Math.max(...pts.map((p) => p[1]));
  const loader = new THREE.TextureLoader();
  const load = (file: string, srgb: boolean) => {
    const t = loader.load(`models/street-facade/${file}`);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1 / (z1 - z0), 1 / (y1 - y0));
    t.offset.set(-z0 / (z1 - z0), -y0 / (y1 - y0));
    t.anisotropy = 8;
    t.channel = 0;
    return t;
  };
  return new THREE.MeshStandardMaterial({
    map: load('albedo.jpg', true),
    normalMap: load('normal.jpg', false),
    aoMap: load('ao.jpg', false),
    aoMapIntensity: 0.9,
    roughness: 0.9,
  });
}

/** Stone copings on the gable's steps: on every top edge of the front (the outline runs clockwise, so those go toward +z). */
function Copings({ mats }: { mats: Mats }) {
  const tops = useMemo(() => {
    const pts = GABLE.map(([u, v]) => P(u, v));
    const out: { z: number; y: number; w: number }[] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [za, ya] = pts[i];
      const [zb, yb] = pts[i + 1];
      if (Math.abs(ya - yb) < 1e-6 && zb > za) out.push({ z: (za + zb) / 2, y: ya, w: zb - za });
    }
    return out;
  }, []);
  return (
    <>
      {tops.map(({ z, y, w }) => (
        <mesh key={`${z}-${y}`} position={[F + 0.12, y + 0.04, z]} material={mats.stone} castShadow receiveShadow>
          <boxGeometry args={[0.34, 0.08, w + 0.06]} />
        </mesh>
      ))}
    </>
  );
}

/** A box whose UVs run in metres on every face, so tiled brick and stone keep their true size. */
function MBox({ size, ...props }: { size: [number, number, number] } & React.ComponentProps<'mesh'>) {
  const geo = useMemo(() => {
    const [w, h, d] = size;
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    // Faces in order +x, −x, +y, −y, +z, −z; four vertices each.
    const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) uv.setXY(f * 4 + i, uv.getX(f * 4 + i) * dims[f][0], uv.getY(f * 4 + i) * dims[f][1]);
    return g;
  }, [size]);
  return <mesh geometry={geo} {...props} />;
}

/** A wall in a vertical plane: the shape's x runs along +z (facing −x, across the street) or −z (facing +x, the hall's side). */
function Wall({
  outline,
  holes = [],
  x,
  facing,
  material,
}: {
  outline: [number, number][];
  holes?: THREE.Path[];
  x: number;
  facing: -1 | 1;
  material: THREE.Material;
}) {
  const geo = useMemo(() => shapeGeo(outline, holes), [outline, holes]);
  return <mesh geometry={geo} material={material} position-x={x} rotation-y={facing === -1 ? -Math.PI / 2 : Math.PI / 2} castShadow receiveShadow />;
}

const rectPath = (s0: number, s1: number, y0: number, y1: number) =>
  new THREE.Path([new THREE.Vector2(s0, y0), new THREE.Vector2(s1, y0), new THREE.Vector2(s1, y1), new THREE.Vector2(s0, y1)]);


/**
 * A window in a house front at x (the wall facing −x, its depth running +x;
 * with `facing` 1, the wall faces +x and depth runs −x): a stone surround, a
 * reveal, leaded glass, and below `split` a pair of shutters closed over the
 * lower lights, as on Delft fronts.
 */
function Window({ o, x, facing = -1, m, split, shutter, transom = true, surround = true }: { o: Opening; x: number; facing?: -1 | 1; m: Mats; split?: number; shutter?: THREE.Material; transom?: boolean; surround?: boolean }) {
  const d = -facing; // into the wall
  const w = o.z1 - o.z0;
  const h = o.y1 - o.y0;
  const zc = (o.z0 + o.z1) / 2;
  const depth = 0.18;
  const glassTop = o.y1;
  const glassBottom = split ?? o.y0;
  const cames = useMemo(() => {
    const t = m.cames.map!.clone();
    t.repeat.set(w / 0.32, (glassTop - glassBottom) / 0.32);
    t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: t, color: '#b9b3a6', alphaTest: 0.5, roughness: 0.5, metalness: 0.4 });
  }, [m, w, glassTop, glassBottom]);
  const rot = facing === -1 ? -Math.PI / 2 : Math.PI / 2;
  const fw = 0.08;
  return (
    <group userData={{ kit: { type: 'window', o, x, facing, split: split ?? null, shutter: shutter?.name ?? null, transom, surround } }}>
      {/* Reveal. */}
      {[o.z0, o.z1].map((z, i) => (
        <mesh key={i} position={[x + d * depth / 2, o.y0 + h / 2, z]} material={m.stone} receiveShadow>
          <boxGeometry args={[depth, h, 0.02]} />
        </mesh>
      ))}
      <mesh position={[x + d * depth / 2, o.y1, zc]} material={m.stone} receiveShadow>
        <boxGeometry args={[depth, 0.02, w]} />
      </mesh>
      <mesh position={[x + d * depth / 2, o.y0, zc]} material={m.stone} receiveShadow>
        <boxGeometry args={[depth, 0.04, w + 0.04]} />
      </mesh>
      {/* Glass with its lead cames, set well back; opaque, so nothing shows behind it. */}
      <group position={[x + d * depth * 0.75, (glassTop + glassBottom) / 2, zc]} rotation-y={rot}>
        <mesh material={m.glass}>
          <planeGeometry args={[w, glassTop - glassBottom]} />
        </mesh>
        <mesh position-z={0.004} material={cames}>
          <planeGeometry args={[w, glassTop - glassBottom]} />
        </mesh>
      </group>
      {/* Shutters closed over the lower lights. */}
      {split !== undefined && shutter && (
        <group position={[x + d * depth * 0.55, (o.y0 + split) / 2, zc]} rotation-y={rot}>
          {[-1, 1].map((s) => (
            <group key={s} position-x={(s * w) / 4}>
              <mesh material={shutter} castShadow receiveShadow>
                <boxGeometry args={[w / 2 - 0.02, split - o.y0 - 0.02, 0.035]} />
              </mesh>
              {[0.22, 0.78].map((t) => (
                <mesh key={t} position={[-s * w * 0.06, (split - o.y0) * (t - 0.5), 0.022]} material={m.iron}>
                  <boxGeometry args={[w * 0.32, 0.03, 0.006]} />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      )}
      {/* Mullion and transom, and the stone surround proud of the brick. */}
      <mesh position={[x + d * depth * 0.6, o.y0 + h / 2, zc]} material={m.frameWood} castShadow>
        <boxGeometry args={[0.07, h, 0.07]} />
      </mesh>
      {transom && (
        <mesh position={[x + d * depth * 0.6, split ?? o.y0 + h * 0.62, zc]} material={m.frameWood} castShadow>
          <boxGeometry args={[0.07, 0.07, w]} />
        </mesh>
      )}
      {surround &&
        (
          [
            [o.z0 - fw / 2, o.y0 + h / 2, fw, h + 2 * fw],
            [o.z1 + fw / 2, o.y0 + h / 2, fw, h + 2 * fw],
            [zc, o.y1 + fw / 2, w, fw],
            [zc, o.y0 - fw / 2, w + 0.1, fw],
          ] as const
        ).map(([z, y, sw, sh], i) => (
          <mesh key={i} position={[x - d * 0.025, y, z]} material={m.stone} castShadow receiveShadow>
            <boxGeometry args={[0.05, sh, sw]} />
          </mesh>
        ))}
    </group>
  );
}

/** A round-headed opening as a path from y0 up: straight sides to `spring`, a half-round head. */
function archFrom(z0: number, z1: number, y0: number, spring: number): THREE.Path {
  const r = (z1 - z0) / 2;
  const p = new THREE.Path();
  p.moveTo(z0, y0);
  p.lineTo(z1, y0);
  p.lineTo(z1, spring);
  p.absarc((z0 + z1) / 2, spring, r, 0, Math.PI, false);
  p.lineTo(z0, y0);
  return p;
}

/**
 * Vermeer's *Little Street*, rebuilt across the street from the hall's east
 * frame: the red-brick house with its step gable, whitewashed below, the
 * green shutters closed and the door open; the yard wall with its arched
 * door and the open gang through to a sunlit yard; the low house on the
 * left under its ivy; the roofs beyond. The women have gone in; their work
 * is left where it was. Behind the visitor, the house they came from, the
 * landing they stepped out on and the stair down. Room-local coordinates.
 */
/** The street's light bake (its settings come from DelftHouse, which knows the room's turn). */
export const STREET_BAKE = 'figurative-street';

export function Street({ m, bake, gain }: { m: DelftMaterials; bake: BakeSettings; gain: number }) {
  const mats = useMemo(buildMats, []);
  // Out on the landing or below it, the lobby (kept in view behind the house's front door) would rise over the roofs.
  const group = useRef<THREE.Group>(null);
  useGroupBake(group, STREET_BAKE, gain);
  const local = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    local.copy(camera.position);
    g.worldToLocal(local);
    const out = local.x > S.houseX - 0.05 && useMuseum.getState().isolatedShown === 'figurative';
    if (out !== useMuseum.getState().outdoors) useMuseum.setState({ outdoors: out });
  });

  const geo = useMemo(() => {
    // The main house front: two-stepped gable after the painting, continued past its right edge.
    const g: [number, number][] = GABLE.map(([u, v]) => P(u, v));
    g[0][1] = G;
    g[g.length - 1][1] = G;
    const H = HOUSE;
    const holes = [H.bigWindow, H.door, H.rightWindow, H.upperL, H.upperR, H.gableWindow].map((o) => rectPath(o.z0, o.z1, o.y0, o.y1));
    // The door's tall round-headed niche, from the lintel up: the leaded light sits at its back.
    const n = NICHE;
    holes.push(archFrom(n.z0, n.z1, n.y0, n.spring));
    // The yard wall between the left house and the main house, with the arched door and the gang.
    const yard: [number, number][] = [
      [YARD.left, G],
      [H.left, G],
      [H.left, YARD.top],
      [YARD.left, YARD.top],
    ];
    const a = YARD.arch;
    const r = (a.z1 - a.z0) / 2;
    const yardHoles = [archPath(a.z0, a.z1, a.y1 - r - G), rectPath(YARD.gang.z0, YARD.gang.z1, 0, YARD.gang.y1 - G)];
    const yardOutline = yard.map(([z, y]) => [z, y - G] as [number, number]);
    return { front: g, holes, yardGeo: shapeGeo(yardOutline, yardHoles) };
  }, []);

  const kitMaterial = useMemo(() => {
    // The kit models its planks; the wood is painted flat, the plank texture would only darken it.
    const flat = Object.fromEntries(
      (['pale', 'greyWood', 'darkWood', 'oak'] as const).map((k) => [k, new THREE.MeshStandardMaterial({ color: mats[k].color, roughness: 0.8 })]),
    ) as Record<string, THREE.Material>;
    return (name: string) => flat[name] ?? (mats as Record<string, THREE.Material>)[name];
  }, [mats]);
  return (
    <group ref={group} userData={{ kitRoot: 'street', bakeId: STREET_BAKE, bakeSettings: bake }}>
      {/* Windows, doors, roofs, chimneys and ironwork modelled in Blender (scripts/blender/kit.py); the simple parts below stand in until it loads. */}
      {!NO_KIT && <KitModel url="models/street-kit/kit.gltf.json" root={group} material={kitMaterial} />}
      <Ground mats={mats} />
      <HallFront mats={mats} m={m} />
      <Bordes mats={mats} />

      {/* The main house. */}
      {/* Modelled brick by brick in Blender (scripts/blender/street_facade.py) and baked onto the flat front: bond,
          arches, string courses, limewash and repairs are all in its textures. */}
      {/* It keeps live sun: its own Blender textures carry its shading, and the live light brings out their relief. */}
      <group userData={{ bake: 'occluder' }}>
        <Wall outline={geo.front} holes={geo.holes} x={F} facing={-1} material={mats.facade} />
      </group>
      <Copings mats={mats} />
      <Window o={HOUSE.bigWindow} x={F} m={mats} split={HOUSE.bigSplit} shutter={mats.green} />
      <Window o={HOUSE.rightWindow} x={F} m={mats} />
      <DoorNiche mats={mats} />
      <Window o={HOUSE.upperL} x={F} m={mats} split={HOUSE.upperSplit} shutter={mats.pale} />
      <Window o={HOUSE.upperR} x={F} m={mats} split={HOUSE.upperSplit} shutter={mats.pale} />
      <Window o={HOUSE.gableWindow} x={F} m={mats} split={(HOUSE.gableWindow.y0 + HOUSE.gableWindow.y1) / 2} shutter={mats.pale} />
      {/* The red shutter of the right window, swung open flat against the brick. */}
      <mesh userData={{ kit: { type: 'shutterOpen', o: HOUSE.redShutter, x: F, paint: 'red' } }} position={[F - 0.03, (HOUSE.redShutter.y0 + HOUSE.redShutter.y1) / 2, (HOUSE.redShutter.z0 + HOUSE.redShutter.z1) / 2]} material={mats.red} castShadow receiveShadow>
        <boxGeometry args={[0.04, HOUSE.redShutter.y1 - HOUSE.redShutter.y0, HOUSE.redShutter.z1 - HOUSE.redShutter.z0]} />
      </mesh>
      <OpenDoor mats={mats} />
      <HouseBody mats={mats} />
      <Benches mats={mats} />
      <AnchorIrons mats={mats} />

      {/* The yard wall, its arched door shut, the gang's door open. */}
      <group position-y={G}>
        <FacadeMesh tag={{ id: 'street-yard', tone: 'dark', base: 0, seed: 11 }} geometry={geo.yardGeo} fallback={mats.brickDark} position-x={F} rotation-y={-Math.PI / 2} castShadow receiveShadow />
      </group>
      <YardWall mats={mats} />
      <Gang mats={mats} />

      <SkyBackdrop />
      <LeftHouse mats={mats} />
      <Beyond mats={mats} />
      <RightHouses mats={mats} />
      <StreetEnds mats={mats} />
    </group>
  );
}

/** Cobbles from house to house, the gutter running out of the gang, the flagged stoep before the benches. */
function Ground({ mats }: { mats: Mats }) {
  const gutter = useMemo(() => {
    const from = new THREE.Vector2(F, (YARD.gang.z0 + YARD.gang.z1) / 2);
    const to = new THREE.Vector2(8.2, 5.6);
    return { mid: from.clone().add(to).multiplyScalar(0.5), len: from.distanceTo(to), angle: Math.atan2(to.y - from.y, to.x - from.x) };
  }, []);
  const z0 = S.walk.z0 - 4;
  const z1 = S.walk.z1 + 4;
  return (
    <>
      <MPlane w={F - S.houseX + 0.2} h={z1 - z0} rotation-x={-Math.PI / 2} position={[(F + S.houseX) / 2, G, (z0 + z1) / 2]} material={mats.cobbles} receiveShadow />
      {/* A strip of blue-stone flags along the hall's house, where the stair comes down. */}
      <MPlane w={0.9} h={z1 - z0} rotation-x={-Math.PI / 2} position={[S.houseX + 0.45, G + 0.003, (z0 + z1) / 2]} material={mats.sidewalk} receiveShadow />
      <MPlane w={gutter.len} h={0.2} rotation={[-Math.PI / 2, 0, -gutter.angle]} position={[gutter.mid.x, G + 0.004, gutter.mid.y]} material={mats.gutter} receiveShadow />
      {/* The stoep: flags along the main house, a step's height. */}
      <mesh position={[F - 0.35, G + 0.04, (HOUSE.left + HOUSE.right) / 2]} material={mats.sidewalk} receiveShadow castShadow>
        <boxGeometry args={[0.7, 0.08, HOUSE.right - HOUSE.left]} />
      </mesh>
    </>
  );
}

/**
 * The street's two ends, closed by houses standing across it (the street
 * turns there): a gable each, facing back up the street, in the same brick.
 */
function StreetEnds({ mats }: { mats: Mats }) {
  const w = F - S.houseX + 0.6;
  const cx = (F + S.houseX) / 2;
  const open = (h: number): Opening[] => [
    { z0: -w / 2 + 1.0, z1: -w / 2 + 2.2, y0: G + 0.9, y1: G + 2.4 },
    { z0: -0.5, z1: 0.5, y0: G, y1: G + 2.2 },
    { z0: w / 2 - 2.2, z1: w / 2 - 1.0, y0: G + 0.9, y1: G + 2.4 },
    { z0: -w / 2 + 1.0, z1: -w / 2 + 2.2, y0: G + 3.4, y1: G + 4.6 },
    { z0: w / 2 - 2.2, z1: w / 2 - 1.0, y0: G + 3.4, y1: G + 4.6 },
    { z0: -0.5, z1: 0.5, y0: G + h - 1.6, y1: G + h - 0.6 },
  ];
  return (
    <>
      <group position={[cx, 0, S.walk.z0 - 1.6]} rotation-y={Math.PI / 2}>
        <GabledHouse x={0} z0={-w / 2} z1={w / 2} eave={G + 5.6} ridge={G + 9.4} depth={7} mats={mats} openings={open(9.4)} tone="brickCool" fid="street-end-s" />
      </group>
      <group position={[cx, 0, S.walk.z1 + 1.6]} rotation-y={-Math.PI / 2}>
        <GabledHouse x={0} z0={-w / 2} z1={w / 2} eave={G + 5.0} ridge={G + 8.6} depth={7} mats={mats} openings={open(8.6)} tone="brickWarm" fid="street-end-n" />
      </group>
    </>
  );
}

/** The niche over the door: brick at its back with the leaded light in it (the ring of headers round its arch is in the front's textures). */
function DoorNiche({ mats }: { mats: Mats }) {
  const n = NICHE;
  const depth = 0.14;
  const geo = useMemo(() => {
    const back = new THREE.Shape(archFrom(n.z0, n.z1, n.y0, n.spring).getPoints(24));
    const L = HOUSE.doorLight;
    back.holes.push(rectPath(L.z0, L.z1, n.y0 + 0.08, Math.min(L.y1, n.spring + n.r * 0.6)));
    return { back: new THREE.ShapeGeometry(back, 24) };
  }, [n]);
  const L = HOUSE.doorLight;
  const light: Opening = { z0: L.z0, z1: L.z1, y0: n.y0 + 0.08, y1: Math.min(L.y1, n.spring + n.r * 0.6) };
  return (
    <group>
      <mesh geometry={geo.back} material={mats.brick} position-x={F + depth} rotation-y={-Math.PI / 2} receiveShadow />
      {/* The niche's sides and soffit. */}
      {[n.z0, n.z1].map((z) => (
        <mesh key={z} position={[F + depth / 2, (n.y0 + n.spring) / 2, z]} material={mats.brickDark}>
          <boxGeometry args={[depth, n.spring - n.y0, 0.01]} />
        </mesh>
      ))}
      <Window o={light} x={F + depth} m={mats} transom={false} surround={false} />
    </group>
  );
}

/** The main house's door, open into a dark front room where a stool and a basket of sewing were left. */
function OpenDoor({ mats }: { mats: Mats }) {
  const d = HOUSE.door;
  const w = d.z1 - d.z0;
  const h = d.y1 - d.y0;
  return (
    <group>
     <group userData={{ kit: { type: 'mainDoor', o: d, x: F, lightY0: HOUSE.doorLight.y0, G } }}>
      {/* Stone step. */}
      <mesh position={[F - 0.12, G + 0.07, (d.z0 + d.z1) / 2]} material={mats.blueStone} castShadow receiveShadow>
        <boxGeometry args={[0.36, 0.14, w + 0.3]} />
      </mesh>
      {/* Stone lintel between door and the light above. */}
      <mesh position={[F - 0.02, (d.y1 + HOUSE.doorLight.y0) / 2, (d.z0 + d.z1) / 2]} material={mats.stone} castShadow>
        <boxGeometry args={[0.06, HOUSE.doorLight.y0 - d.y1 + 0.02, w + 0.16]} />
      </mesh>
      {[d.z0 - 0.04, d.z1 + 0.04].map((z) => (
        <mesh key={z} position={[F - 0.02, d.y0 + h / 2, z]} material={mats.stone} castShadow>
          <boxGeometry args={[0.06, h, 0.08]} />
        </mesh>
      ))}
     </group>
      {/* The room inside. */}
      {/* Starts behind the wall's depth, so its ceiling never shows in the niche or the window recesses. */}
      <mesh position={[F + 1.7, G + 1.5, (d.z0 + d.z1) / 2]} material={mats.interior}>
        <boxGeometry args={[3.0, 3, 2.6]} />
      </mesh>
      {/* The leaf, swung in against the left reveal. */}
      <group position={[F + 0.1, d.y0, d.z0 + 0.04]} rotation-y={-0.1} userData={{ kit: { type: 'leaf', w, h, paint: 'darkWood' } }}>
        <mesh position={[w / 2, h / 2, 0]} material={mats.darkWood} castShadow>
          <boxGeometry args={[w - 0.02, h - 0.02, 0.05]} />
        </mesh>
      </group>
      <Prop id="wooden_stool_02" position={[F + 0.75, G, (d.z0 + d.z1) / 2 + 0.15]} rotation-y={0.4} />
      <Prop id="wicker_basket_01" position={[F + 0.55, G, (d.z0 + d.z1) / 2 - 0.2]} scale={0.8} />
    </group>
  );
}

/** The main house's sides and roof, seen above the yard wall and from along the street. */
function HouseBody({ mats }: { mats: Mats }) {
  const depth = 9;
  // Low enough that the gable's steps stand clear above the roof, as a parapet, the sky showing in the notches.
  const eave = 2.2;
  const ridge = 6.5;
  const zc = Z(0.8);
  const geo = useMemo(() => {
    const side = shapeGeo([
      [0, G],
      [depth, G],
      [depth, eave],
      [0, eave],
    ]);
    // The roof: two slopes from the eaves at the house's sides up to a ridge running back from the gable.
    const g = new THREE.BufferGeometry();
    const L = HOUSE.left;
    const R = HOUSE.right;
    const v = [
      [F + 0.3, eave, L], [F + depth, eave, L], [F + depth, ridge, zc], [F + 0.3, ridge, zc],
      [F + 0.3, ridge, zc], [F + depth, ridge, zc], [F + depth, eave, R], [F + 0.3, eave, R],
    ].flat();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const uv = [0, 0, depth, 0, depth, zc - L, 0, zc - L, 0, 0, depth, 0, depth, R - zc, 0, R - zc];
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]);
    g.computeVertexNormals();
    return { side, roof: g };
  }, [eave, ridge, zc]);
  const roofMat = useMemo(() => {
    const r = mats.roof.clone();
    r.side = THREE.DoubleSide;
    return r;
  }, [mats]);
  return (
    <>
      <FacadeMesh tag={{ id: 'street-body-l', tone: 'red', base: G, seed: 21 }} geometry={geo.side} fallback={mats.brick} position={[F + depth, 0, HOUSE.left]} rotation-y={Math.PI} castShadow receiveShadow />
      <FacadeMesh tag={{ id: 'street-body-r', tone: 'red', base: G, seed: 22 }} geometry={geo.side} fallback={mats.brick} position={[F, 0, HOUSE.right]} castShadow receiveShadow />
      <mesh geometry={geo.roof} material={roofMat} userData={{ kit: { type: 'roof', tris: true } }} castShadow receiveShadow />
    </>
  );
}

/** Plain benches against the fronts, as in the painting: one under the big window, one by the right window, one on the left. */
function Benches({ mats }: { mats: Mats }) {
  const benches: [number, number][] = [
    [Z(0.51), Z(0.765)],
    [Z(0.89), Z(1.0)],
    [Z(0.095), Z(0.15)],
  ];
  return (
    <>
      {benches.map(([z0, z1]) => (
        <group key={z0} position={[F - 0.2, G, (z0 + z1) / 2]} userData={{ kit: { type: 'bench', len: z1 - z0 } }}>
          <mesh position-y={0.46} material={mats.greyWood} castShadow receiveShadow>
            <boxGeometry args={[0.34, 0.05, z1 - z0]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[0, 0.22, s * ((z1 - z0) / 2 - 0.08)]} material={mats.greyWood} castShadow>
              <boxGeometry args={[0.3, 0.44, 0.05]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Where the two children knelt by the bench: a spinning top on its side, its whip, a few marbles. */}
      <group position={[F - 0.75, G, Z(0.66)]}>
        <mesh position={[0, 0.03, 0]} rotation={[0, 0.6, Math.PI / 2 - 0.35]} material={mats.red} castShadow>
          <coneGeometry args={[0.03, 0.07, 14]} />
        </mesh>
        <mesh position={[0.12, 0.008, 0.16]} rotation={[0, 0.9, Math.PI / 2]} material={mats.darkWood} castShadow>
          <cylinderGeometry args={[0.006, 0.006, 0.34, 6]} />
        </mesh>
        {[
          [-0.18, -0.1],
          [-0.24, 0.05],
          [0.2, -0.22],
          [0.05, 0.3],
        ].map(([dx, dz], i) => (
          <mesh key={i} position={[dx, 0.012, dz]} material={i % 2 ? mats.blueStone : mats.pale} castShadow>
            <sphereGeometry args={[0.012, 10, 8]} />
          </mesh>
        ))}
      </group>
      {/* The broom the maid in the gang leant by its door, and a stool and a tub left by the right-hand bench. */}
      <Prop id="wooden_broom" position={[F - 0.12, G, YARD.gang.z0 - 0.12]} rotation={[0, 0.4, 0.16]} />
      <Prop id="wooden_stool_02" position={[F - 0.65, G, Z(0.97)]} rotation-y={0.8} />
      <Prop id="wooden_bucket_02" position={[F - 0.9, G, Z(1.05)]} rotation-y={1.6} scale={0.9} />
      {/* A pail left at the gang's door. */}
      <Prop id="wooden_bucket_01" position={[F - 0.45, G, YARD.gang.z0 - 0.35]} rotation-y={0.7} scale={0.85} />
      {/* The little box by the left bench. */}
      <mesh position={[F - 0.3, G + 0.18, Z(0.19)]} material={mats.pale} castShadow receiveShadow>
        <boxGeometry args={[0.3, 0.36, 0.3]} />
      </mesh>
    </>
  );
}

/** Wall anchors: the iron S-bars that tie the front to the floor beams. */
function AnchorIrons({ mats }: { mats: Mats }) {
  const at: [number, number][] = [
    [0.55, 0.41], [0.86, 0.12], [0.69, 0.15], [0.98, 0.12], [0.75, 0.43],
  ];
  return (
    <>
      {at.map(([u, v]) => {
        const [z, y] = P(u, v);
        return (
          <mesh key={`${u}-${v}`} position={[F - 0.02, y, z]} rotation-x={0.5} material={mats.iron} userData={{ kit: { type: 'anchor' } }}>
            <boxGeometry args={[0.02, 0.36, 0.035]} />
          </mesh>
        );
      })}
    </>
  );
}

/** Red tiles along the top of the yard wall, and the limewash on its foot. */
function YardWall({ mats }: { mats: Mats }) {
  const len = HOUSE.left - YARD.left;
  const limeGeo = useMemo(() => {
    const top = Y(0.66);
    const pts: [number, number][] = [[YARD.left, G], [YARD.arch.z0, G], [YARD.arch.z0, top]];
    pts.push([YARD.left, top + 0.1]);
    const mid: [number, number][] = [[YARD.arch.z1, G], [YARD.gang.z0, G], [YARD.gang.z0, top + 0.12], [YARD.arch.z1, top - 0.05]];
    const right: [number, number][] = [[YARD.gang.z1, G], [HOUSE.left, G], [HOUSE.left, top + 0.02], [YARD.gang.z1, top + 0.1]];
    return [shapeGeo(pts), shapeGeo(mid), shapeGeo(right)];
  }, []);
  return (
    <>
      <mesh position={[F + 0.05, YARD.top + 0.04, (YARD.left + HOUSE.left) / 2]} rotation-x={0.1} material={mats.tile} userData={{ kit: { type: 'wallTiles', len } }} castShadow receiveShadow>
        <boxGeometry args={[0.32, 0.07, len]} />
      </mesh>
      {limeGeo.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.limewash} position-x={F - 0.006} rotation-y={-Math.PI / 2} receiveShadow />
      ))}
      {/* The arched door, shut, set back in the wall. */}
      <ArchedDoor mats={mats} />
      {/* The yard behind the wall: a floor, so nothing shows beneath. */}
      <MPlane w={6} h={len + 2} rotation-x={-Math.PI / 2} position={[F + 3, G + 0.001, (YARD.left + HOUSE.left) / 2]} material={mats.sidewalk} receiveShadow />
    </>
  );
}

function ArchedDoor({ mats }: { mats: Mats }) {
  const a = YARD.arch;
  const r = (a.z1 - a.z0) / 2;
  const geo = useMemo(() => {
    const p = archPath(a.z0, a.z1, a.y1 - r - G);
    return new THREE.ShapeGeometry(new THREE.Shape(p.getPoints(24)), 24);
  }, [a, r]);
  return (
    <group position={[F + 0.16, G, 0]}>
      <mesh geometry={geo} material={mats.darkWood} rotation-y={-Math.PI / 2} userData={{ kit: { type: 'archDoor', z0: a.z0, z1: a.z1, spring: a.y1 - r - G } }} receiveShadow />
      {/* Reveal round the arch: the wall's thickness, limewashed. */}
      <mesh position={[-0.08, (a.y1 - r - G) / 2, a.z0]} material={mats.limewash}>
        <boxGeometry args={[0.16, a.y1 - r - G, 0.01]} />
      </mesh>
      <mesh position={[-0.08, (a.y1 - r - G) / 2, a.z1]} material={mats.limewash}>
        <boxGeometry args={[0.16, a.y1 - r - G, 0.01]} />
      </mesh>
    </group>
  );
}

/**
 * The gang through the yard wall: its plank door standing open, a narrow
 * whitewashed way to a sunlit yard where a bucket and a broom were put down.
 */
function Gang({ mats }: { mats: Mats }) {
  const g = YARD.gang;
  const w = g.z1 - g.z0;
  const len = 4.2;
  const h = YARD.top - G;
  return (
    <group>
      {/* Its side walls and the yard's far wall, all whitewashed; brick paving. */}
      {[g.z0, g.z1].map((z, i) => (
        <MPlane key={z} w={len} h={h} position={[F + len / 2, G + h / 2, z]} rotation-y={i === 0 ? 0 : Math.PI} material={mats.limewash} receiveShadow castShadow />
      ))}
      <MPlane w={w + 2} h={h - 0.1} position={[F + len, G + (h - 0.1) / 2, (g.z0 + g.z1) / 2 + 0.6]} rotation-y={-Math.PI / 2} material={mats.limewash} receiveShadow />
      <MPlane w={len} h={w} rotation-x={-Math.PI / 2} position={[F + len / 2, G + 0.003, (g.z0 + g.z1) / 2]} material={mats.sidewalk} receiveShadow />
      {/* The door, open inward against the left wall. */}
      <group position={[F + 0.12, G, g.z0 + 0.02]} rotation-y={-0.12} userData={{ kit: { type: 'leaf', w: w - 0.04, h: g.y1 - G - 0.03, paint: 'greyWood', z: 0.03 } }}>
        <mesh position={[w / 2, (g.y1 - G) / 2, 0.03]} material={mats.greyWood} castShadow receiveShadow>
          <boxGeometry args={[w - 0.04, g.y1 - G - 0.03, 0.05]} />
        </mesh>
      </group>
      {/* A runnel down the middle of the gang, out under the door to the street's gutter. */}
      <MPlane w={len} h={0.16} rotation-x={-Math.PI / 2} position={[F + len / 2, G + 0.006, (g.z0 + g.z1) / 2 + 0.1]} material={mats.gutter} receiveShadow />
      <Prop id="wooden_bucket_02" position={[F + 3.2, G, g.z1 - 0.3]} />
      <Prop id="wooden_bucket_02" position={[F + 2.6, G, g.z1 - 0.25]} rotation-y={1.2} scale={0.9} />
      <Prop id="wooden_broom" position={[F + 3.6, G, g.z0 + 0.12]} rotation={[0.15, 0.3, 0.05]} />
    </group>
  );
}

/**
 * The low house on the left: its gable to the street, its long tiled roof
 * running back from it (the slope the painting shows receding past the yard
 * wall), dormers and chimneys along it, ivy massed over its corner, two
 * windows by its bench and a limewashed foot.
 */
function LeftHouse({ mats }: { mats: Mats }) {
  const z0 = -3.6;
  const z1 = YARD.left;
  const eave = Y(0.52);
  const zc = Z(-0.04);
  const ridge = Y(0.235);
  const depth = 13;
  const win: Opening = { ...box(-0.02, 0.11, 0.7, 0.78) };
  const win2: Opening = { z0: z0 + 0.6, z1: z0 + 1.6, y0: win.y0, y1: win.y1 };
  const upper: Opening = { z0: zc - 0.45, z1: zc + 0.45, y0: eave + 0.5, y1: eave + 1.7 };
  const geo = useMemo(() => {
    const front = shapeGeo(
      [
        [z0, G],
        [z1, G],
        [z1, eave],
        [zc, ridge],
        [z0, eave],
      ],
      [win, win2, upper].map((o) => rectPath(o.z0, o.z1, o.y0, o.y1)),
    );
    const roof = new THREE.BufferGeometry();
    const v = [
      [F - 0.2, eave - 0.1, z0 - 0.25], [F + depth, eave - 0.1, z0 - 0.25], [F + depth, ridge, zc], [F - 0.2, ridge, zc],
      [F - 0.2, ridge, zc], [F + depth, ridge, zc], [F + depth, eave - 0.1, z1 + 0.25], [F - 0.2, eave - 0.1, z1 + 0.25],
    ].flat();
    roof.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const sl = Math.hypot(zc - z0, ridge - eave);
    const sr = Math.hypot(z1 - zc, ridge - eave);
    roof.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, depth, 0, depth, sl, 0, sl, 0, 0, depth, 0, depth, sr, 0, sr], 2));
    roof.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]);
    roof.computeVertexNormals();
    // The long side wall under the eave, seen over the yard wall.
    const side = shapeGeo([
      [0, G],
      [depth, G],
      [depth, eave],
      [0, eave],
    ]);
    return { front, roof, side };
  }, [z0, z1, eave, zc, ridge, win, win2, upper]);
  const roofMat = useMemo(() => {
    const r = mats.roof.clone();
    r.side = THREE.DoubleSide;
    return r;
  }, [mats]);
  // Ivy: leafy cards massed over the house's right corner, up the gable and onto the roof.
  const ivy = useMemo(() => {
    const out: { p: [number, number, number]; s: number; r: number; ry: number }[] = [];
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 70; i++) {
      const t = rnd();
      const onRoof = false;
      const y = onRoof ? eave + rnd() * (ridge - eave) * 0.7 : G + 1.0 + t * (eave - G);
      const z = onRoof ? z1 - rnd() * 1.8 : z1 - 0.15 - rnd() * (0.6 + t * 1.8);
      out.push({ p: [F - 0.05 - rnd() * 0.2 + (onRoof ? rnd() * 1.5 : 0), y, z], s: 0.7 + rnd() * 0.8, r: (rnd() - 0.5) * 1.2, ry: (rnd() - 0.5) * 0.9 });
    }
    return out;
  }, [z1, eave, ridge]);
  return (
    <group>
      <FacadeMesh tag={{ id: 'street-left', tone: 'dark', base: G, socle: win.y0 - G - 0.02, seed: 31 }} geometry={geo.front} fallback={mats.brickDark} position-x={F} rotation-y={-Math.PI / 2} castShadow receiveShadow />
      <FacadeMesh tag={{ id: 'street-left-side', tone: 'dark', base: G, seed: 32 }} geometry={geo.side} fallback={mats.brickDark} position={[F, 0, z1]} castShadow receiveShadow />
      {/* Limewashed foot, up to the window sills (painted in the wall's own texture). */}
      <mesh visible={NO_FACADE} position={[F - 0.006, (G + win.y0) / 2, (z0 + z1) / 2]} rotation-y={-Math.PI / 2} material={mats.limewash} receiveShadow>
        <planeGeometry args={[z1 - z0, win.y0 - G - 0.02]} />
      </mesh>
      <Window o={win} x={F} m={mats} />
      <Window o={win2} x={F} m={mats} />
      <Window o={upper} x={F} m={mats} split={(upper.y0 + upper.y1) / 2} shutter={mats.green} />
      <mesh geometry={geo.roof} material={roofMat} userData={{ kit: { type: 'roof', tris: true } }} castShadow receiveShadow />
      <group userData={{ kit: { type: 'gable', x: F, z0, z1, zc, eave, ridge, keep: true } }} />
      {/* Dormers and chimneys along the roof. */}
      {[3.5, 7.5].map((d) => (
        <group key={d} position={[F + d, (eave + ridge) / 2, (zc + z1) / 2 + 0.2]} userData={{ kit: { type: 'dormer', w: 1, h: 1.1, d: 0.9, pitch: 0.35 } }}>
          <MBox size={[1, 1.1, 0.9]} material={mats.brickDark} castShadow receiveShadow />
          <mesh position={[0, 0.65, 0]} rotation-x={0.35} material={roofMat} castShadow>
            <boxGeometry args={[1.15, 0.06, 1.1]} />
          </mesh>
        </group>
      ))}
      {[5.5, 10.5].map((d) => (
        <MBox key={d} size={[0.5, 1.4, 0.45]} position={[F + d, ridge + 0.4, zc]} material={mats.brickDark} userData={{ kit: { type: 'chimney', w: 0.5, h: 1.4, d: 0.45 } }} castShadow />
      ))}
      {ivy.map(({ p, s, r, ry }, i) => (
        <mesh key={i} position={p} rotation={[0, -Math.PI / 2 + ry, r]} material={mats.ivy}>
          <planeGeometry args={[s, s]} />
        </mesh>
      ))}
    </group>
  );
}

/** Far off between the roofs, as in the painting: a step-gabled house and another roof with its chimneys. */
function Beyond({ mats }: { mats: Mats }) {
  return (
    <>
      <GabledHouse x={F + 7} z0={0.6} z1={2.6} eave={G + 3.6} ridge={G + 5.4} depth={5} mats={mats} haze />
    </>
  );
}

const TONE = { brick: 'red', brickDark: 'dark', brickWarm: 'warm', brickCool: 'cool' } as const;

/** A plain brick house with its gable to the street (front at x, facing −x), and a chimney. */
function GabledHouse({
  x,
  z0,
  z1,
  eave,
  ridge,
  depth,
  mats,
  haze = false,
  openings = [],
  tone = 'brickDark',
  fid,
}: {
  x: number;
  z0: number;
  z1: number;
  eave: number;
  ridge: number;
  depth: number;
  mats: Mats;
  haze?: boolean;
  openings?: readonly Opening[];
  tone?: 'brick' | 'brickDark' | 'brickWarm' | 'brickCool';
  /** Its front's own painted texture (see facade.tsx); the limewashed foot is painted in it. */
  fid?: string;
}) {
  const zc = (z0 + z1) / 2;
  const geo = useMemo(() => {
    const front = shapeGeo(
      [
        [z0, G],
        [z1, G],
        [z1, eave],
        [zc, ridge],
        [z0, eave],
      ],
      openings.map((o) => rectPath(o.z0, o.z1, o.y0, o.y1)),
    );
    const roof = new THREE.BufferGeometry();
    const v = [
      [x - 0.15, eave, z0 - 0.1], [x + depth, eave, z0 - 0.1], [x + depth, ridge, zc], [x - 0.15, ridge, zc],
      [x - 0.15, ridge, zc], [x + depth, ridge, zc], [x + depth, eave, z1 + 0.1], [x - 0.15, eave, z1 + 0.1],
    ].flat();
    roof.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const slope = Math.hypot(zc - z0, ridge - eave);
    roof.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, depth, 0, depth, slope, 0, slope, 0, 0, depth, 0, depth, slope, 0, slope], 2));
    roof.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]);
    roof.computeVertexNormals();
    return { front, roof };
  }, [x, z0, z1, eave, ridge, depth, zc, openings]);
  const roofMat = useMemo(() => {
    if (haze) return mats.hazeRoof;
    const r = mats.roof.clone();
    r.side = THREE.DoubleSide;
    return r;
  }, [mats, haze]);
  const wall = haze ? mats.hazeBrick : mats[tone];
  return (
    <group>
      {fid && !haze ? (
        <FacadeMesh tag={{ id: fid, tone: TONE[tone], base: G, socle: 0.8, seed: Math.round(z0 * 7) }} geometry={geo.front} fallback={wall} position-x={x} rotation-y={-Math.PI / 2} castShadow receiveShadow />
      ) : (
        <mesh geometry={geo.front} material={wall} position-x={x} rotation-y={-Math.PI / 2} castShadow receiveShadow={!haze} />
      )}
      {openings.map((o, i) =>
        o.y0 <= G + 0.01 ? (
          // A door: plank leaf set back in the opening.
          <group key={i} userData={{ kit: { type: 'door', o, x, paint: i % 2 ? 'oak' : 'green', G } }}>
            <mesh position={[x + 0.08, (o.y0 + o.y1) / 2, (o.z0 + o.z1) / 2]} material={i % 2 ? mats.oak : mats.green} castShadow receiveShadow>
              <boxGeometry args={[0.05, o.y1 - o.y0, o.z1 - o.z0]} />
            </mesh>
            {/* Its stone surround and a threshold step. */}
            {[o.z0 - 0.07, o.z1 + 0.07].map((z) => (
              <mesh key={z} position={[x - 0.03, (o.y0 + o.y1 + 0.1) / 2, z]} material={mats.stone} castShadow receiveShadow>
                <boxGeometry args={[0.08, o.y1 - o.y0 + 0.1, 0.14]} />
              </mesh>
            ))}
            <mesh position={[x - 0.03, o.y1 + 0.1, (o.z0 + o.z1) / 2]} material={mats.stone} castShadow receiveShadow>
              <boxGeometry args={[0.1, 0.16, o.z1 - o.z0 + 0.32]} />
            </mesh>
            <mesh position={[x - 0.15, G + 0.06, (o.z0 + o.z1) / 2]} material={mats.blueStone} castShadow receiveShadow>
              <boxGeometry args={[0.32, 0.12, o.z1 - o.z0 + 0.2]} />
            </mesh>
          </group>
        ) : (
          <Window key={i} o={o} x={x} m={mats} split={(o.y0 + o.y1) / 2} shutter={[mats.green, mats.greyWood, mats.green, mats.red, mats.darkWood][(i + Math.round(z0)) % 5]} />
        ),
      )}
      {/* A limewashed foot, as on every house in the painting, broken at doors. */}
      {!haze &&
        (!fid || NO_FACADE) &&
        socle(z0, z1, openings).map(([a, b]) => (
          <MPlane key={a} w={b - a} h={0.8} position={[x - 0.012, G + 0.4, (a + b) / 2]} rotation-y={-Math.PI / 2} material={mats.limewash} receiveShadow />
        ))}
      <mesh geometry={geo.roof} material={roofMat} userData={haze ? undefined : { kit: { type: 'roof', tris: true } }} castShadow receiveShadow />
      {!haze && <group userData={{ kit: { type: 'gable', x, z0, z1, zc, eave, ridge, keep: true } }} />}
      <mesh position={[x + depth * 0.6, ridge + 0.3, zc + 0.6]} material={wall} userData={haze ? undefined : { kit: { type: 'chimney', w: 0.4, h: 1.2, d: 0.5 } }} castShadow>
        <boxGeometry args={[0.4, 1.2, 0.5]} />
      </mesh>
    </group>
  );
}

/** Spans along a house front between its doors, for the limewashed foot. */
function socle(z0: number, z1: number, openings: readonly Opening[]): [number, number][] {
  const doors = openings.filter((o) => o.y0 <= G + 0.01).sort((a, b) => a.z0 - b.z0);
  const out: [number, number][] = [];
  let at = z0;
  for (const d of doors) {
    if (d.z0 > at) out.push([at, d.z0]);
    at = Math.max(at, d.z1);
  }
  if (at < z1) out.push([at, z1]);
  return out;
}

/** The houses on along the street past the main house, beyond the painting's right edge. */
function RightHouses({ mats }: { mats: Mats }) {
  const z0 = HOUSE.right;
  const a: Opening[] = [
    { z0: z0 + 0.7, z1: z0 + 2.1, y0: G + 0.9, y1: G + 2.5 },
    { z0: z0 + 0.7, z1: z0 + 2.1, y0: G + 3.6, y1: G + 5.0 },
  ];
  const b: Opening[] = [
    { z0: z0 + 3.6, z1: z0 + 4.8, y0: G + 0.9, y1: G + 2.4 },
    { z0: z0 + 5.4, z1: z0 + 6.4, y0: G + 0.9, y1: G + 2.4 },
  ];
  return (
    <>
      <GabledHouse x={F} z0={z0} z1={z0 + 2.9} eave={G + 6.4} ridge={G + 9.6} depth={8} mats={mats} openings={a} tone="brickWarm" fid="street-right1" />
      <GabledHouse x={F} z0={z0 + 2.9} z1={18} eave={G + 4.6} ridge={G + 7.6} depth={8} mats={mats} openings={b} fid="street-right2" />
    </>
  );
}

/** An alpha ramp that fades a backdrop's top and sides into the sky dome behind it (the dome shows past its edges). */
function edgeFade(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const u = x / 127;
      const v = y / 127; // 0 at the top
      const side = Math.min(1, Math.min(u, 1 - u) / 0.25);
      const top = Math.min(1, v / 0.3);
      const a = Math.round(255 * side * side * (3 - 2 * side) * top * top * (3 - 2 * top));
      const i = (y * 128 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = a;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

/** A painted Dutch sky far behind the houses: blue overhead, heaped clouds lit from the left, as in the picture. */
function SkyBackdrop() {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: vermeerSky(), alphaMap: edgeFade(), transparent: true, fog: false, depthWrite: false, toneMapped: true }), []);
  return (
    <mesh position={[F + 45, 12, 5]} rotation-y={-Math.PI / 2} material={mat} renderOrder={-9} userData={{ kitSkip: true, bake: 'skip' }}>
      <planeGeometry args={[150, 75]} />
    </mesh>
  );
}

/**
 * The house the visitor came out of, seen from the street: tall and narrow,
 * its hall high above the cobbles (the frame they stepped through), with
 * neighbours either side. Faces +x at the hall's outer wall.
 */
function HallFront({ mats, m }: { mats: Mats; m: DelftMaterials }) {
  const X = S.houseX;
  const fw = S.frame.width;
  const fz0 = 5 - fw / 2;
  const fz1 = 5 + fw / 2;
  const geo = useMemo(() => {
    // Shape x runs along −z on a wall facing +x.
    const s = (z: number) => -z;
    const hall: [number, number][] = [
      [s(0.85), G], [s(9.15), G], [s(9.15), 4.6], [s(8.4), 4.6], [s(8.4), 5.8], [s(7.6), 5.8], [s(7.6), 7.0], [s(6.8), 7.0], [s(6.8), 8.2],
      [s(3.2), 8.2], [s(3.2), 7.0], [s(2.4), 7.0], [s(2.4), 5.8], [s(1.6), 5.8], [s(1.6), 4.6], [s(0.85), 4.6],
    ];
    const holes = [
      rectPath(s(fz1), s(fz0), 0, S.frame.height),
      rectPath(s(2.6), s(1.4), G + 0.9, G + 2.4),
      rectPath(s(5.45), s(4.55), 5.0, 6.3),
    ];
    const left: [number, number][] = [[s(-7.5), G], [s(0.85), G], [s(0.85), 3.9], [s(-1.8), 6.9], [s(-4.6), 3.9], [s(-7.5), 3.9]];
    const right: [number, number][] = [[s(9.15), G], [s(17), G], [s(17), 3.4], [s(13.1), 6.6], [s(9.15), 3.4]];
    return {
      hall: shapeGeo(hall, holes),
      left: shapeGeo(left, [rectPath(s(-0.6), s(-1.6), G + 0.9, G + 2.3), rectPath(s(-3.5), s(-4.5), G + 0.9, G + 2.3), rectPath(s(-1.4), s(-2.2), 1.2, 2.6)]),
      right: shapeGeo(right, [rectPath(s(14.6), s(13.4), G + 0.9, G + 2.3), rectPath(s(13.6), s(12.6), 0.8, 2.2)]),
    };
  }, [fz0, fz1]);
  const wins: Opening[] = [
    { z0: 1.4, z1: 2.6, y0: G + 0.9, y1: G + 2.4 },
    { z0: 4.55, z1: 5.45, y0: 5.0, y1: 6.3 },
    { z0: -1.6, z1: -0.6, y0: G + 0.9, y1: G + 2.3 },
    { z0: -4.5, z1: -3.5, y0: G + 0.9, y1: G + 2.3 },
    { z0: -2.2, z1: -1.4, y0: 1.2, y1: 2.6 },
    { z0: 13.4, z1: 14.6, y0: G + 0.9, y1: G + 2.3 },
    { z0: 12.6, z1: 13.6, y0: 0.8, y1: 2.2 },
  ];
  // It casts no shadow in the street's sun (as Vermeer has the cobbles lit to his feet); the hall's own walls and
  // ceiling keep that light out of the house.
  return (
    <group userData={{ noStreetShadow: true }}>
      <FacadeMesh tag={{ id: 'street-hall', tone: 'dark', base: G, socle: 0.8, seed: 41 }} geometry={geo.hall} fallback={mats.brickDark} position-x={X} rotation-y={Math.PI / 2} castShadow receiveShadow />
      <FacadeMesh tag={{ id: 'street-hall-l', tone: 'cool', base: G, socle: 0.8, seed: 42 }} geometry={geo.left} fallback={mats.brickCool} position-x={X} rotation-y={Math.PI / 2} castShadow receiveShadow />
      <FacadeMesh tag={{ id: 'street-hall-r', tone: 'red', base: G, socle: 0.8, seed: 43 }} geometry={geo.right} fallback={mats.brick} position-x={X} rotation-y={Math.PI / 2} castShadow receiveShadow />
      {wins.map((o, i) => (
        <Window key={i} o={o} x={X} facing={1} m={mats} split={o.y0 < 0 ? (o.y0 + o.y1) / 2 : undefined} shutter={i % 2 ? mats.green : mats.red} />
      ))}
      {/* A limewashed foot along the house, as on every house in the street. */}
      <MPlane visible={NO_FACADE} w={24.5} h={0.8} position={[X + 0.012, G + 0.4, 4.75]} rotation-y={Math.PI / 2} material={mats.limewash} receiveShadow />
      {/* The frame's opening through the wall's thickness. */}
      {[fz0, fz1].map((z, i) => (
        <mesh key={z} position={[(4 + X) / 2, S.frame.height / 2, z]} rotation-y={i === 0 ? 0 : Math.PI} material={m.plaster}>
          <planeGeometry args={[X - 4, S.frame.height]} />
        </mesh>
      ))}
      <mesh position={[(4 + X) / 2, S.frame.height, 5]} rotation={[Math.PI / 2, 0, Math.PI / 2]} material={m.plaster}>
        <planeGeometry args={[fw, X - 4]} />
      </mesh>
      {/* The same ebony frame on the street face: from outside too, it is a picture's edge. */}
      <group position={[X, 0, 5]} rotation-y={Math.PI / 2}>
        <PictureFrameDoor o={{ offset: 0, width: fw, bottom: 0, top: S.frame.height }} ebony={m.ebony} ripple={m.ebonyRipple} gilt={m.gilt} />
      </group>
    </group>
  );
}

/** The landing outside the frame, its stone base, and the stair down along the house front to the street. */
function Bordes({ mats }: { mats: Mats }) {
  const X = S.houseX;
  const L = S.landing;
  const steps = 18;
  const run = (S.stairEnd - L.z1) / steps;
  const rise = -G / steps;
  const w = L.x1 - X;
  return (
    <group>
      {/* The landing slab, cobbled on top like the street below so the picture's foreground runs on unbroken, and the masonry under it. */}
      <MPlane w={L.z1 - L.z0} h={w} rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[(X + L.x1) / 2, 0.002, (L.z0 + L.z1) / 2]} material={mats.cobbles} receiveShadow />
      <mesh position={[(X + L.x1) / 2, -0.09, (L.z0 + L.z1) / 2]} material={mats.blueStone} castShadow receiveShadow>
        <boxGeometry args={[w + 0.04, 0.18, L.z1 - L.z0 + 0.04]} />
      </mesh>
      <MBox size={[w - 0.08, -G - 0.18, L.z1 - L.z0 - 0.08]} position={[(X + L.x1) / 2 - 0.04, (G - 0.18) / 2, (L.z0 + L.z1) / 2]} material={mats.brickDark} castShadow receiveShadow />
      {/* The steps, each a block of stone down to the street. */}
      {Array.from({ length: steps }, (_, i) => {
        const top = -rise * (i + 1);
        return (
          <group key={i}>
            {/* The tread, and under it the stair's brick body. */}
            <MBox size={[w, 0.06, run + 0.03]} position={[(X + L.x1) / 2, top - 0.03, L.z1 + run * (i + 0.5)]} material={mats.blueStone} castShadow receiveShadow />
            <MBox size={[w - 0.06, top - 0.06 - G, run]} position={[(X + L.x1) / 2 - 0.03, (G + top - 0.06) / 2, L.z1 + run * (i + 0.5)]} material={mats.brickDark} castShadow receiveShadow />
          </group>
        );
      })}
      {/* An iron rail down the stair's open side, starting past the frame's view. */}
      <StairRail mats={mats} x={L.x1 - 0.04} z0={L.z1 + 0.4} z1={S.stairEnd - 0.1} y0={-rise * (0.4 / run)} y1={G + rise * 0.3} />
    </group>
  );
}

function StairRail({ mats, x, z0, z1, y0, y1 }: { mats: Mats; x: number; z0: number; z1: number; y0: number; y1: number }) {
  // Wrought-iron balusters under an oak handrail, with a stout newel at each end.
  const n = Math.max(2, Math.round((z1 - z0) / 0.16));
  const len = Math.hypot(z1 - z0, y1 - y0);
  const ang = Math.atan2(y1 - y0, z1 - z0);
  return (
    <group userData={{ kit: { type: 'rail', x, z0, z1, y0, y1 } }}>
      {Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n;
        const end = i === 0 || i === n;
        return (
          <mesh key={i} position={[x, y0 + (y1 - y0) * t + (end ? 0.5 : 0.44), z0 + (z1 - z0) * t]} material={end ? mats.oak : mats.darkWood} castShadow>
            <boxGeometry args={end ? [0.09, 1.0, 0.09] : [0.018, 0.88, 0.018]} />
          </mesh>
        );
      })}
      <mesh position={[x, (y0 + y1) / 2 + 0.9, (z0 + z1) / 2]} rotation-x={-ang} material={mats.oak} castShadow>
        <boxGeometry args={[0.07, 0.06, len]} />
      </mesh>
      <mesh position={[x, (y0 + y1) / 2 + 0.06, (z0 + z1) / 2]} rotation-x={-ang} material={mats.iron} castShadow>
        <boxGeometry args={[0.03, 0.03, len]} />
      </mesh>
    </group>
  );
}

