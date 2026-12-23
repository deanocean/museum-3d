import { createPortal, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { useMuseum } from '../../../state/store';
import * as THREE from 'three';
import { COURTYARD, FOOTPRINTS, FRONT_DOOR_SIZE, KITCHEN_DOOR, STREET } from '../../../content/rooms/figurative';
import type { Vec2 } from '../../../content/types';
import { scannedMaterial } from '../../../lib/scannedMaterial';
import { outlineGeometry } from '../../../lib/uvPlane';
import type { ThemeProps } from '../types';
import { Courtyard, COURTYARD_SHADOW_LAYER } from './Courtyard';
import { houseDoor } from './houseDoor';
import { Kitchen, KITCHEN_WINDOW } from './Kitchen';
import { Street, STREET_SHADOW_LAYER } from './Street';
import { BakePortal, SkyPortal, BeamedCeiling, CrossWindow, WindowGlow, faceOf, Footprint, PictureFrameDoor, Reveal, WallFace, WallGroup, type Opening } from './parts';
import { Chandelier } from './Chandelier';
import { Sunbeams, type WindowRect } from './Sunbeams';
import { HallFurniture } from './HallFurniture';
import { Decor } from './Decor';
import { tiled } from './Courtyard';
import { HallDetails } from './HallDetails';
import { useGroupBake } from '../../bake/useGroupBake';
import type { BakeSettings } from '../../bake/exportBake';
import { DELFT_TILE, delftTiles, MARBLE_SQUARE, marbleChecker, marbleRoughness, PLASTER_STAIN_TILE, plasterStains, weatheredPlanks } from './textures';

/** Height of the front hall and of the kitchen, metres. */
export const HALL_HEIGHT = 4.2;
export const KITCHEN_HEIGHT = 3.2;
/** Thickness drawn for outside walls at their openings. */
const WALL_DEPTH = 0.32;

/** The sun: high in the south and a little east, so it slants in through the south windows toward the back walls. */
export const SUN_DIR = new THREE.Vector3(0.25, 0.68, 0.72).normalize();

/** Frame openings on the hall walls: [wall index, offset] → size of the painting's frame. */
const FRAMES = {
  courtyard: { wall: 0, o: { offset: 0, width: COURTYARD.frame.width, bottom: 0, top: COURTYARD.frame.height } as Opening },
  street: { wall: 1, o: { offset: 0, width: STREET.frame.width, bottom: 0, top: STREET.frame.height } as Opening },
};
/** The front door (wall 2), onto the side passage from the lobby; keep in step with the room's doorway. */
const FRONT_DOOR: Opening = { offset: 0, width: FRONT_DOOR_SIZE.width, bottom: 0, top: FRONT_DOOR_SIZE.height };
/** The leaded light over the front door (its glass is drawn with the gang, which is always there with the hall). */
const FRONT_TRANSOM: Opening = { offset: 0, width: FRONT_DOOR_SIZE.width, bottom: FRONT_DOOR_SIZE.transom.bottom, top: FRONT_DOOR_SIZE.transom.top };

/** The two street windows either side of the front door (wall 2). */
const HALL_WINDOWS: Opening[] = [
  { offset: -2.7, width: 1.05, bottom: 1.45, top: 3.75 },
  { offset: 2.7, width: 1.05, bottom: 1.45, top: 3.75 },
];

/**
 * The windows the sun comes through, in the room's local frame: the two
 * street windows (wall 2, z = 9; offset +2.7 is x −2.7) and the Milkmaid's
 * (wall 4, z = 6.4, x −6.5…−5.5). Keep in step with HALL_WINDOWS and Kitchen's WINDOW.
 */
const SUNLIT_WINDOWS: WindowRect[] = [
  { x0: -3.22, x1: -2.18, y0: 1.5, y1: 3.7, z: 9 },
  { x0: 2.18, x1: 3.22, y0: 1.5, y1: 3.7, z: 9 },
  { x0: -6.45, x1: -5.55, y0: 1.25, y1: 2.7, z: 6.4 },
];

export interface DelftMaterials {
  plaster: THREE.MeshStandardMaterial;
  kitchenPlaster: THREE.MeshStandardMaterial;
  oak: THREE.MeshStandardMaterial;
  beam: THREE.MeshStandardMaterial;
  ebony: THREE.MeshStandardMaterial;
  ebonyRipple: THREE.MeshStandardMaterial;
  gilt: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  wornBrass: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  blackMarble: THREE.MeshStandardMaterial;
}

function useDelftMaterials(): DelftMaterials {
  return useMemo(() => {
    const m = build();
    // Age on the plaster: grime, patches, nail holes (WallFace UVs run in metres).
    m.plaster.map = tiled(plasterStains(0.7), PLASTER_STAIN_TILE);
    m.kitchenPlaster.map = tiled(plasterStains(0.85), PLASTER_STAIN_TILE * 0.75);
    m.plaster.needsUpdate = m.kitchenPlaster.needsUpdate = true;
    // Old oak takes little of the sky's reflection.
    m.beam.envMapIntensity = 0.25;
    m.beam.roughness = 0.95;
    // Daylight falls from the windows low in the walls: plaster darkens toward the ceiling.
    shadeTowardCeiling(m.plaster, 1.6, 4.2, 0.62);
    shadeTowardCeiling(m.kitchenPlaster, 1.4, 3.2, 0.7);
    return m;
  }, []);
}

/** Darkens a material with height (local y between y0 and y1, down to `floor` of its colour). */
function shadeTowardCeiling(mat: THREE.Material, y0: number, y1: number, floor: number) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vShadeY;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvShadeY = (modelMatrix * vec4(transformed, 1.0)).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vShadeY;')
      .replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.rgb *= mix(1.0, ${floor.toFixed(3)}, smoothstep(${y0.toFixed(3)}, ${y1.toFixed(3)}, vShadeY));`);
  };
  mat.customProgramCacheKey = () => `shade-${y0}-${y1}-${floor}`;
}

function build(): DelftMaterials {
  {
    const gilt = new THREE.MeshStandardMaterial({ color: '#c9a259', metalness: 0.9, roughness: 0.35 });
    const ebony = scannedMaterial('dark_wood', { uvTile: 1, color: '#2b2522', roughness: 0.42, normalScale: 0.5 }, { color: '#16120f' });
    return {
      plaster: scannedMaterial('painted_plaster_wall', { uvTile: 1, color: '#e2d5bb', useColorMap: false, normalScale: 0.8, aoIntensity: 0.4 }, { color: '#e9e1d0' }),
      kitchenPlaster: scannedMaterial('painted_plaster_wall', { uvTile: 1, color: '#d8c9ab', useColorMap: false, normalScale: 1.3, aoIntensity: 0.7, sizeScale: 0.8 }, { color: '#d9ccb2' }),
      oak: scannedMaterial('medieval_wood', { uvTile: 1, color: '#a07a52', roughness: 0.85, normalScale: 0.5 }, { color: '#6a4c32' }),
      beam: scannedMaterial('medieval_wood', { uvTile: 1, color: '#8a6a4a', roughness: 0.9 }, { color: '#4a3626' }),
      ebony,
      gilt,
      ebonyRipple: (() => {
        const m = ebony.clone();
        m.roughness = 0.28;
        return m;
      })(),
      brass: new THREE.MeshStandardMaterial({ color: '#d8b060', metalness: 1, roughness: 0.22 }),
      iron: new THREE.MeshStandardMaterial({ color: '#1e1b18', metalness: 0.6, roughness: 0.55 }),
      wornBrass: new THREE.MeshStandardMaterial({ color: '#7d6338', metalness: 0.8, roughness: 0.55 }),
      blackMarble: new THREE.MeshStandardMaterial({ color: '#16130f', roughness: 0.3 }),
    };
  }
}

/**
 * The house's lights: the sun and the glow of its windows. They live at the
 * top of the scene, always there and merely dimmed to nothing while the house
 * is hidden, so the number of lights never changes as the house comes and
 * goes: a change would make every material in view recompile, a visible stall.
 *
 * They come up with the opening of the front door. Area lights know no walls,
 * so some of this light reaches the gang: rising with the door it is daylight
 * spilling out, switched on at once it was the gang changing under one's feet.
 */
export function HouseLights({ room }: ThemeProps) {
  const scene = useThree((s) => s.scene);
  const { placement, walls } = room;
  const id = room.def.id;
  const group = useRef<THREE.Group>(null);
  const lights = useRef<{ light: THREE.Light; on: number }[] | null>(null);
  const level = useRef(0);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (!lights.current) {
      const found: { light: THREE.Light; on: number }[] = [];
      g.traverse((o) => {
        if ((o as THREE.Light).isLight) found.push({ light: o as THREE.Light, on: (o as THREE.Light).intensity });
      });
      lights.current = found;
    }
    const s = useMuseum.getState();
    const shown = s.isolatedShown === id;
    const inside = s.insideRoom && s.currentRoomId === id;
    const target = !shown ? 0 : inside ? 1 : THREE.MathUtils.smoothstep(houseDoor.open, 0, 0.9);
    // Eased, so stepping over the threshold with the door half open shows no jump either.
    level.current = shown ? level.current + (target - level.current) * Math.min(1, dt * 5) : 0;
    for (const { light, on } of lights.current) {
      light.intensity = on * level.current;
      const shadow = (light as THREE.SpotLight).shadow;
      if (shadow) shadow.autoUpdate = shown;
    }
  });
  return createPortal(
    <group ref={group} userData={{ lightsOf: id }} position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <WallGroup wall={walls[2]}>
        {HALL_WINDOWS.map((o, i) => (
          <WindowGlow key={i} o={o} intensity={10} />
        ))}
      </WallGroup>
      <WallGroup wall={walls[4]}>
        <WindowGlow o={KITCHEN_WINDOW} intensity={11} color="#e9eef2" />
      </WallGroup>
      <Sun />
      <GangAwning />
      <CourtyardSun />
      <StreetSun />
    </group>,
    scene,
  );
}

/**
 * Gallery VI as a house in Delft: the front hall with its three picture-frame
 * doors and the Milkmaid's kitchen behind the west one. See
 * src/content/rooms/figurative.ts for the plan. Built on the visitor's way
 * down the gang (ThemeEntry.onDemand); its lights are HouseLights.
 */
export function DelftHouse({ room }: ThemeProps) {
  const { placement, walls } = room;
  const m = useDelftMaterials();
  const root = useRef<THREE.Group>(null);
  const baked = useRef<THREE.Group>(null);
  useGroupBake(baked, HOUSE_BAKE, HOUSE_BAKE_GAIN);
  // Everything in the house casts shadows in the street's sun (see STREET_SHADOW_LAYER), again as models arrive.
  useEffect(() => {
    const mark = () => {
      const visit = (o: THREE.Object3D) => {
        if (o.userData.noStreetShadow) return;
        o.layers.enable(STREET_SHADOW_LAYER);
        o.children.forEach(visit);
      };
      if (root.current) visit(root.current);
    };
    mark();
    const timers = [1000, 3000, 8000, 15000].map((t) => setTimeout(mark, t));
    return () => timers.forEach(clearTimeout);
  }, []);
  const floor = useMemo(() => {
    const map = marbleChecker().clone();
    map.center.set(0.5, 0.5);
    map.rotation = Math.PI / 4;
    map.needsUpdate = true;
    const rough = marbleRoughness().clone();
    rough.center.set(0.5, 0.5);
    rough.rotation = Math.PI / 4;
    rough.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, color: '#e9e2d2', envMapIntensity: 0.55 });
    const hall: Vec2[] = [
      [-4, 1],
      [4, 1],
      [4, 9],
      [-4, 9],
    ];
    return { mat, geo: outlineGeometry(hall, MARBLE_SQUARE * 4) };
  }, []);

  // Oak boards between the beams, running across them (the plane's v runs along z).
  const ceiling = useMemo(() => {
    const map = weatheredPlanks().clone();
    map.repeat.set(8 / 1.1, 8 / 2.4);
    map.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map, color: '#dcc0a0', roughness: 0.9, side: THREE.DoubleSide });
  }, []);

  // The shared wall between hall and kitchen, seen from each side.
  const hallFace = useMemo(() => faceOf([-4, 6.4], [-4, 3], [1, 0]), []);
  const kitchenDoor: Opening = useMemo(() => {
    const zc = (KITCHEN_DOOR.z0 + KITCHEN_DOOR.z1) / 2;
    return { offset: -(zc - 4.7), width: KITCHEN_DOOR.z1 - KITCHEN_DOOR.z0, bottom: 0, top: KITCHEN_DOOR.height };
  }, []);

  return (
    <group ref={root} position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <group ref={baked} userData={{ bakeId: HOUSE_BAKE, bakeSettings: houseBakeSettings(room) }}>
      <mesh geometry={floor.geo} material={floor.mat} receiveShadow />

      {/* Hall walls. */}
      {/* The courtyard side casts no shadow: the courtyard's sun comes in over the house. */}
      <WallFace wall={walls[0]} height={HALL_HEIGHT} material={m.plaster} openings={[FRAMES.courtyard.o]} castShadow={false} />
      <WallFace wall={walls[1]} height={HALL_HEIGHT} material={m.plaster} openings={[FRAMES.street.o]} castShadow={false} />
      <WallFace wall={walls[2]} height={HALL_HEIGHT} material={m.plaster} openings={[FRONT_DOOR, FRONT_TRANSOM, ...HALL_WINDOWS]} />
      <WallFace wall={walls[3]} height={HALL_HEIGHT} material={m.plaster} />
      <WallFace wall={walls[7]} height={HALL_HEIGHT} material={m.plaster} />
      <WallFace wall={hallFace} height={HALL_HEIGHT} material={m.plaster} openings={[kitchenDoor]} />

      {/* A row of Delft tiles along the foot of the hall's walls, broken at the doors. */}
      <Skirting wall={walls[0]} gaps={[{ offset: 0, width: FRAMES.courtyard.o.width }]} />
      <Skirting wall={walls[1]} gaps={[{ offset: 0, width: FRAMES.street.o.width }]} />
      <Skirting wall={walls[2]} gaps={[{ offset: 0, width: FRONT_DOOR.width }]} />
      <Skirting wall={walls[3]} gaps={[]} />
      <Skirting wall={walls[7]} gaps={[]} />
      <Skirting wall={hallFace} gaps={[{ offset: kitchenDoor.offset, width: kitchenDoor.width + 0.6 }]} />

      {/* Street windows either side of the front door, and the door's own deep reveal. */}
      <WallGroup wall={walls[2]}>
        {HALL_WINDOWS.map((o, i) => (
          <group key={i}>
            <Reveal o={o} depth={WALL_DEPTH} material={m.plaster} />
            <CrossWindow o={o} depth={WALL_DEPTH} oak={m.oak} brightness={2.6} outside={{ distance: 0.7, size: 2.4 }} />
            {/* Plain oak sill board inside. */}
            <mesh position={[o.offset, o.bottom - 0.02, 0.04]} material={m.oak} castShadow receiveShadow>
              <boxGeometry args={[o.width + 0.16, 0.04, 0.12]} />
            </mesh>
          </group>
        ))}
      </WallGroup>

      {/* The three picture frames. West: the kitchen, open. North and east: curtained for now. */}
      <WallGroup wall={hallFace}>
        <Reveal o={kitchenDoor} depth={0.2} material={m.plaster} />
        <PictureFrameDoor o={kitchenDoor} ebony={m.ebony} ripple={m.ebonyRipple} gilt={m.gilt} />
      </WallGroup>
      <WallGroup wall={walls[FRAMES.courtyard.wall]}>
        <PictureFrameDoor o={FRAMES.courtyard.o} ebony={m.ebony} ripple={m.ebonyRipple} gilt={m.gilt} />
      </WallGroup>
      <WallGroup wall={walls[FRAMES.street.wall]}>
        <PictureFrameDoor o={FRAMES.street.o} ebony={m.ebony} ripple={m.ebonyRipple} gilt={m.gilt} />
      </WallGroup>

      {/* In the bake, daylight enters by the windows; the painted worlds beyond the frames give a softer light of their own. */}
      <WallGroup wall={walls[FRAMES.courtyard.wall]}>
        <BakePortal o={FRAMES.courtyard.o} light={{ color: '#f2dcb8', strength: 3 }} />
      </WallGroup>
      <WallGroup wall={walls[FRAMES.street.wall]}>
        <BakePortal o={FRAMES.street.o} light={{ color: '#dfe3e6', strength: 2 }} />
      </WallGroup>
      <WallGroup wall={walls[4]}>
        <SkyPortal o={KITCHEN_WINDOW} depth={WALL_DEPTH} />
      </WallGroup>
      <WallGroup wall={walls[2]}>
        {HALL_WINDOWS.map((o, i) => (
          <SkyPortal key={i} o={o} depth={WALL_DEPTH} />
        ))}
        <BakePortal o={FRONT_DOOR} />
        <BakePortal o={FRONT_TRANSOM} />
      </WallGroup>

      <WallGroup wall={walls[2]}>
        <Reveal o={FRONT_DOOR} depth={0.12} material={m.plaster} />
        <Reveal o={FRONT_TRANSOM} depth={0.12} material={m.plaster} />
      </WallGroup>

      <BeamedCeiling x0={-4} x1={4} z0={1} z1={9} y={HALL_HEIGHT} spacing={0.95} beam={m.beam} plaster={ceiling} />
      <Chandelier position={[0, HALL_HEIGHT, 5]} brass={m.brass} />

      {Object.entries(FOOTPRINTS).map(([id, f]) => (
        <Footprint key={id} at={f.at} yaw={f.yaw} brass={m.wornBrass} />
      ))}

      <HallFurniture oak={m.oak} brass={m.brass} />
      <HallDetails oak={m.oak} brass={m.brass} ebony={m.ebony} />
      <Decor oak={m.oak} ebony={m.ebony} brass={m.brass} />
      <Kitchen room={room} materials={m} />
      </group>
      <Courtyard m={m} bake={courtyardBakeSettings(room)} gain={COURTYARD_BAKE_GAIN} />
      <Street m={m} bake={streetBakeSettings(room)} gain={STREET_BAKE_GAIN} />
      <Sunbeams windows={SUNLIT_WINDOWS} sunDir={SUN_DIR} density={0.035} />
    </group>
  );
}

/** The hall and the kitchen have their daylight baked in Blender (scripts/blender/bake_room.py, mode 'full'). */
export const HOUSE_BAKE = 'figurative-house';

/**
 * What Blender lights the house with: the sky seen through every opening and
 * the sun, in the house's world frame. Linear RGB; the sky is radiance, the sun
 * irradiance, in the units of three.js's physically based lights.
 */
function houseBakeSettings(room: ThemeProps['room']): BakeSettings {
  const dir = SUN_DIR.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), room.placement.rotation);
  return {
    mode: 'full',
    res: 2048,
    samples: 160,
    sky: new THREE.Color('#dfe6ee').multiplyScalar(BAKE_SKY).toArray(),
    sun: { dir: dir.toArray(), color: new THREE.Color('#fff0d8').toArray(), strength: BAKE_SUN, angle: 2 },
  };
}
const BAKE_SKY = 12;
const BAKE_SUN = 8;
/** Brightness of the baked light on screen (retunes without a rebake). */
const HOUSE_BAKE_GAIN = 1.3;

/** The courtyard (baked on its own, as COURTYARD_BAKE): out of doors under de Hooch's sun, high on the left, and an open sky. */
/** The courtyard sun's direction, toward the sun, room-local: from the paving up to where CourtyardSun stands. */
const COURTYARD_SUN_DIR = new THREE.Vector3(-4.2, 7.5, 3.15).normalize();
function courtyardBakeSettings(room: ThemeProps['room']): BakeSettings {
  const dir = COURTYARD_SUN_DIR.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), room.placement.rotation);
  return {
    mode: 'full',
    res: 2048,
    samples: 128,
    sky: new THREE.Color('#cfdbe8').multiplyScalar(2).toArray(),
    sun: { dir: dir.toArray(), color: new THREE.Color('#ffe2b4').toArray(), strength: 6, angle: 1.5 },
  };
}
const COURTYARD_BAKE_GAIN = 1.25;

/** Toward the street's sun, room-local: high on the left and behind the painter (as StreetSun). */
const STREET_SUN_DIR = new THREE.Vector3(-0.3, 0.85, -0.45).normalize();
function streetBakeSettings(room: ThemeProps['room']): BakeSettings {
  const dir = STREET_SUN_DIR.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), room.placement.rotation);
  return {
    mode: 'full',
    res: 2048,
    samples: 128,
    sky: new THREE.Color('#c8d6ea').multiplyScalar(2).toArray(),
    sun: { dir: dir.toArray(), color: new THREE.Color('#ffe6c4').toArray(), strength: 7, angle: 1.5 },
  };
}
const STREET_BAKE_GAIN = 0.7;

/** A row of Delft tiles along a wall face, set 8 mm proud of it, with gaps at openings (offset, width). */
function Skirting({ wall, gaps }: { wall: ReturnType<typeof faceOf>; gaps: { offset: number; width: number }[] }) {
  const spans = useMemo(() => {
    const cuts = gaps.map((g) => [g.offset - g.width / 2, g.offset + g.width / 2]).sort((a, b) => a[0] - b[0]);
    const out: { a: number; b: number; mat: THREE.MeshStandardMaterial }[] = [];
    let at = -wall.length / 2;
    const push = (a: number, b: number) => {
      // Whole tiles from the span's start; a cut tile at its end.
      const map = delftTiles().clone();
      map.repeat.set((b - a) / (8 * DELFT_TILE), 1);
      map.needsUpdate = true;
      out.push({ a, b, mat: new THREE.MeshStandardMaterial({ map, roughness: 0.22 }) });
    };
    for (const [a, b] of cuts) {
      if (a > at) push(at, a);
      at = Math.max(at, b);
    }
    if (at < wall.length / 2) push(at, wall.length / 2);
    return out;
  }, [wall, gaps]);
  return (
    <WallGroup wall={wall}>
      {spans.map(({ a, b, mat }) => (
        <mesh key={a} position={[(a + b) / 2, DELFT_TILE / 2, 0.008]} material={mat} receiveShadow>
          <planeGeometry args={[b - a, DELFT_TILE]} />
        </mesh>
      ))}
    </WallGroup>
  );
}

/**
 * The courtyard's own sun, from high on the left as in de Hooch's picture:
 * a spotlight whose cone takes in the courtyard only (the hall stays in the
 * house sun's light), and a soft sky fill over the paving and the house front.
 */
function CourtyardSun() {
  const target = useMemo(() => {
    const t = new THREE.Object3D();
    t.position.set(-0.6, 0, -3.0);
    return t;
  }, []);
  // Close over the courtyard rather than far off: its cone starts just outside the hall's north wall and above its
  // roof line, so no ray runs through the hall (whose walls cast no shadow in this light) to light its inside walls.
  const pos = useMemo(() => new THREE.Vector3(-4.8, 7.5, 0.15), []);
  // Only the courtyard's own things cast shadows in this light: the hall's ceiling and walls stand between it and
  // the paving, but the picture has the sun on the stones.
  const light = useRef<THREE.SpotLight>(null);
  useEffect(() => {
    light.current?.shadow.camera.layers.set(COURTYARD_SHADOW_LAYER);
  }, []);
  return (
    <>
      <primitive object={target} />
      <spotLight
        ref={light}
        position={pos}
        target={target}
        color="#ffe2b4"
        intensity={4.6}
        decay={0}
        angle={0.5}
        penumbra={0.3}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0008}
        shadow-normalBias={0.04}
        shadow-camera-near={2}
        shadow-camera-far={25}
      />
      {/* Skylight: a broad soft panel high over the courtyard facing down, and one facing the house front. */}
      <rectAreaLight position={[-0.6, 7, -1.8]} rotation-x={-Math.PI / 2} width={7} height={5} intensity={1.0} color="#dfe6f0" />
      <rectAreaLight position={[-0.8, 3.2, 0.7]} width={5} height={4} intensity={0.5} color="#e9ecef" />
      {/* Warm light bounced off the sunny paving into the shed's open front. */}
      <rectAreaLight position={[0.45, 1.2, -0.5]} width={1.4} height={2.2} intensity={2.2} color="#f0c896" />
    </>
  );
}

/**
 * Noon sun over the whole house. A spotlight from far off rather than a
 * directional light: its cone takes in hall and kitchen only, so the lobby
 * and the gang (which stay on screen with the house) are never sunlit.
 */
function Sun() {
  const target = useMemo(() => {
    const t = new THREE.Object3D();
    t.position.set(-1.9, 0, 5);
    return t;
  }, []);
  const pos = useMemo(() => SUN_DIR.clone().multiplyScalar(30).add(target.position), [target]);
  const light = useRef<THREE.SpotLight>(null);
  useEffect(() => {
    // Everything the visitor sees (layer 0) casts in this light, and the gang's awning besides (see GangAwning).
    light.current?.shadow.camera.layers.set(0);
    light.current?.shadow.camera.layers.enable(HOUSE_SUN_SHADOW_LAYER);
  }, []);
  return (
    <>
      <primitive object={target} />
      <spotLight
        ref={light}
        position={pos}
        target={target}
        color="#fff1d8"
        intensity={2.6}
        decay={0}
        angle={0.36}
        penumbra={0.15}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        // Near enough to take in the awning over the gang's mouth, 17.5 m down the beam.
        shadow-camera-near={15}
        shadow-camera-far={42}
      />
    </>
  );
}



/** Casters only the house's sun sees. */
const HOUSE_SUN_SHADOW_LAYER = 8;

/**
 * An unseen awning over the lobby's side of the gang's mouth. The house's sun
 * stands beyond the lobby, and its edge slanted in through that open end as a
 * hard wedge on the gang's wall. Only its shadow map has the awning, so the
 * lobby's own light is untouched.
 */
function GangAwning() {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), []);
  const mesh = useRef<THREE.Mesh>(null);
  useEffect(() => mesh.current?.layers.set(HOUSE_SUN_SHADOW_LAYER), []);
  // From just inside the gang (z 17 is the lobby's wall) out over the lobby, at the height of the doorway's head.
  return (
    <mesh ref={mesh} position={[0.8, 3.85, 19.2]} rotation-x={-Math.PI / 2} material={mat} castShadow userData={{ bake: 'skip' }}>
      <planeGeometry args={[6, 4.8]} />
    </mesh>
  );
}

/**
 * The street's light, as in Vermeer's picture: soft daylight from high on the
 * left and behind the painter, full on the house fronts. A spotlight whose
 * shadows come only from the street's own things (the house the visitor came
 * out of among them, so it stops the light at its wall), and a broad skylight
 * over the street.
 */
function StreetSun() {
  const target = useMemo(() => {
    const t = new THREE.Object3D();
    t.position.set(STREET.facadeX, STREET.groundY + 3, 5.5);
    return t;
  }, []);
  const pos = useMemo(() => new THREE.Vector3(-0.3, 0.85, -0.45).normalize().multiplyScalar(40).add(target.position), [target]);
  const light = useRef<THREE.SpotLight>(null);
  const sky = useRef<THREE.RectAreaLight>(null);
  useEffect(() => {
    light.current?.shadow.camera.layers.set(STREET_SHADOW_LAYER);
    // lookAt takes a world point, and the room is placed rotated in the world: aim at the house fronts given in the
    // room's own plan. (Aimed at the raw point, the panel faced the gang and the lobby and lit their walls white.)
    const panel = sky.current;
    if (panel?.parent) {
      panel.parent.updateWorldMatrix(true, false);
      panel.lookAt(panel.parent.localToWorld(new THREE.Vector3(STREET.facadeX + 6, STREET.groundY + 1.5, 5)));
    }
  }, []);
  return (
    <>
      <primitive object={target} />
      <spotLight
        ref={light}
        position={pos}
        target={target}
        color="#fff0d6"
        intensity={1.8}
        decay={0}
        angle={0.3}
        penumbra={0.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.05}
        shadow-radius={8}
        shadow-camera-near={22}
        shadow-camera-far={60}
      />
      {/* Open sky behind the painter: a panel along the hall's house front, facing across at the house fronts. Standing
          in that wall's plane, it throws no light into the hall behind it (an area light casts no shadow). */}
      <rectAreaLight ref={sky} position={[STREET.houseX + 0.25, STREET.groundY + 4.5, 5]} width={22} height={9} intensity={2.4} color="#e6e8ea" />
    </>
  );
}
