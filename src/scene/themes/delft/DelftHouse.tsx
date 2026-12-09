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
import { Kitchen, KITCHEN_WINDOW } from './Kitchen';
import { Street, STREET_SHADOW_LAYER } from './Street';
import { BeamedCeiling, CrossWindow, WindowGlow, faceOf, Footprint, PictureFrameDoor, Reveal, WallFace, WallGroup, type Opening } from './parts';
import { Chandelier } from './Chandelier';
import { Sunbeams, type WindowRect } from './Sunbeams';
import { HallFurniture } from './HallFurniture';
import { Decor } from './Decor';
import { MARBLE_SQUARE, marbleChecker, marbleRoughness } from './textures';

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
      plaster: scannedMaterial('painted_plaster_wall', { uvTile: 1, color: '#e6dece', useColorMap: false, normalScale: 0.8, aoIntensity: 0.4 }, { color: '#e9e1d0' }),
      kitchenPlaster: scannedMaterial('painted_plaster_wall', { uvTile: 1, color: '#cdbfa6', useColorMap: false, normalScale: 1.3, aoIntensity: 0.7, sizeScale: 0.8 }, { color: '#d9ccb2' }),
      oak: scannedMaterial('medieval_wood', { uvTile: 1, color: '#a07a52', roughness: 0.85, normalScale: 0.5 }, { color: '#6a4c32' }),
      beam: scannedMaterial('medieval_wood', { uvTile: 1, color: '#6b5038', roughness: 0.9 }, { color: '#4a3626' }),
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
 * Gallery VI as a house in Delft: the front hall with its three picture-frame
 * doors and the Milkmaid's kitchen behind the west one. See
 * src/content/rooms/figurative.ts for the plan.
 */
export function DelftHouse({ room }: ThemeProps) {
  // Built as soon as the page loads, hidden; the loading screen after Start then draws it once from a few
  // standpoints (ThemeEntry.warmViews, scene/Prewarm), so nothing has to be prepared on the walk in.
  return (
    <>
      <HouseLights room={room} />
      <House room={room} />
    </>
  );
}

/**
 * The house's lights: the sun and the glow of its windows. They live at the
 * top of the scene, always there and merely dimmed to nothing while the house
 * is hidden, so the number of lights never changes as the house comes and
 * goes: a change would make every material in view recompile, a visible stall.
 */
function HouseLights({ room }: ThemeProps) {
  const scene = useThree((s) => s.scene);
  const { placement, walls } = room;
  const id = room.def.id;
  const group = useRef<THREE.Group>(null);
  const lights = useRef<{ light: THREE.Light; on: number }[] | null>(null);
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    if (!lights.current) {
      const found: { light: THREE.Light; on: number }[] = [];
      g.traverse((o) => {
        if ((o as THREE.Light).isLight) found.push({ light: o as THREE.Light, on: (o as THREE.Light).intensity });
      });
      lights.current = found;
    }
    const shown = useMuseum.getState().isolatedShown === id;
    for (const { light, on } of lights.current) {
      light.intensity = shown ? on : 0;
      const shadow = (light as THREE.SpotLight).shadow;
      if (shadow) shadow.autoUpdate = shown;
    }
  });
  return createPortal(
    <group ref={group} position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <WallGroup wall={walls[2]}>
        {HALL_WINDOWS.map((o, i) => (
          <WindowGlow key={i} o={o} intensity={9} />
        ))}
      </WallGroup>
      <WallGroup wall={walls[4]}>
        <WindowGlow o={KITCHEN_WINDOW} intensity={11} color="#e9eef2" />
      </WallGroup>
      <Sun />
      <CourtyardSun />
      <StreetSun />
    </group>,
    scene,
  );
}

function House({ room }: ThemeProps) {
  const { placement, walls } = room;
  const m = useDelftMaterials();
  const root = useRef<THREE.Group>(null);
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
    const mat = new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, color: '#ffffff' });
    const hall: Vec2[] = [
      [-4, 1],
      [4, 1],
      [4, 9],
      [-4, 9],
    ];
    return { mat, geo: outlineGeometry(hall, MARBLE_SQUARE * 4) };
  }, []);

  // The shared wall between hall and kitchen, seen from each side.
  const hallFace = useMemo(() => faceOf([-4, 6.4], [-4, 3], [1, 0]), []);
  const kitchenDoor: Opening = useMemo(() => {
    const zc = (KITCHEN_DOOR.z0 + KITCHEN_DOOR.z1) / 2;
    return { offset: -(zc - 4.7), width: KITCHEN_DOOR.z1 - KITCHEN_DOOR.z0, bottom: 0, top: KITCHEN_DOOR.height };
  }, []);

  return (
    <group ref={root} position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <mesh geometry={floor.geo} material={floor.mat} receiveShadow />

      {/* Hall walls. */}
      {/* The courtyard side casts no shadow: the courtyard's sun comes in over the house. */}
      <WallFace wall={walls[0]} height={HALL_HEIGHT} material={m.plaster} openings={[FRAMES.courtyard.o]} castShadow={false} />
      <WallFace wall={walls[1]} height={HALL_HEIGHT} material={m.plaster} openings={[FRAMES.street.o]} castShadow={false} />
      <WallFace wall={walls[2]} height={HALL_HEIGHT} material={m.plaster} openings={[FRONT_DOOR, FRONT_TRANSOM, ...HALL_WINDOWS]} />
      <WallFace wall={walls[3]} height={HALL_HEIGHT} material={m.plaster} />
      <WallFace wall={walls[7]} height={HALL_HEIGHT} material={m.plaster} />
      <WallFace wall={hallFace} height={HALL_HEIGHT} material={m.plaster} openings={[kitchenDoor]} />

      {/* Black marble skirting round the hall, broken at the doors. */}
      <Skirting wall={walls[0]} material={m.blackMarble} gaps={[{ offset: 0, width: FRAMES.courtyard.o.width }]} />
      <Skirting wall={walls[1]} material={m.blackMarble} gaps={[{ offset: 0, width: FRAMES.street.o.width }]} />
      <Skirting wall={walls[2]} material={m.blackMarble} gaps={[{ offset: 0, width: FRONT_DOOR.width }]} />
      <Skirting wall={walls[3]} material={m.blackMarble} gaps={[]} />
      <Skirting wall={walls[7]} material={m.blackMarble} gaps={[]} />
      <Skirting wall={hallFace} material={m.blackMarble} gaps={[{ offset: kitchenDoor.offset, width: kitchenDoor.width + 0.6 }]} />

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

      <WallGroup wall={walls[2]}>
        <Reveal o={FRONT_DOOR} depth={0.12} material={m.plaster} />
        <Reveal o={FRONT_TRANSOM} depth={0.12} material={m.plaster} />
      </WallGroup>

      <BeamedCeiling x0={-4} x1={4} z0={1} z1={9} y={HALL_HEIGHT} spacing={0.95} beam={m.beam} plaster={m.plaster} />
      <Chandelier position={[0, HALL_HEIGHT, 5]} brass={m.brass} />

      {Object.entries(FOOTPRINTS).map(([id, f]) => (
        <Footprint key={id} at={f.at} yaw={f.yaw} brass={m.wornBrass} />
      ))}

      <HallFurniture oak={m.oak} brass={m.brass} />
      <Decor oak={m.oak} ebony={m.ebony} brass={m.brass} />
      <Kitchen room={room} materials={m} />
      <Courtyard m={m} />
      <Street m={m} />
      <Sunbeams windows={SUNLIT_WINDOWS} sunDir={SUN_DIR} density={0.065} />
    </group>
  );
}

/** A low black marble skirting along a wall face, with gaps at openings (offset, width). */
function Skirting({ wall, material, gaps }: { wall: ReturnType<typeof faceOf>; material: THREE.Material; gaps: { offset: number; width: number }[] }) {
  const spans = useMemo(() => {
    const cuts = gaps.map((g) => [g.offset - g.width / 2, g.offset + g.width / 2]).sort((a, b) => a[0] - b[0]);
    const out: [number, number][] = [];
    let at = -wall.length / 2;
    for (const [a, b] of cuts) {
      if (a > at) out.push([at, a]);
      at = Math.max(at, b);
    }
    if (at < wall.length / 2) out.push([at, wall.length / 2]);
    return out;
  }, [wall, gaps]);
  return (
    <WallGroup wall={wall}>
      {spans.map(([a, b]) => (
        // Its back stands 3 mm off the wall plane: flush, it would fight the far side of the wall (the gang's end wall) and flicker black there.
        <mesh key={a} position={[(a + b) / 2, 0.07, 0.015]} material={material} receiveShadow castShadow>
          <boxGeometry args={[b - a, 0.14, 0.024]} />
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
  const pos = useMemo(() => new THREE.Vector3(-0.6, 0.66, 0.45).normalize().multiplyScalar(30).add(target.position), [target]);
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
        angle={0.25}
        penumbra={0.3}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0008}
        shadow-normalBias={0.06}
        shadow-camera-near={20}
        shadow-camera-far={42}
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
  return (
    <>
      <primitive object={target} />
      <spotLight
        position={pos}
        target={target}
        color="#fff1d8"
        intensity={2.6}
        decay={0}
        angle={0.27}
        penumbra={0.25}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-near={18}
        shadow-camera-far={42}
      />
    </>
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
    t.position.set(11, 0, 5.5);
    return t;
  }, []);
  const pos = useMemo(() => new THREE.Vector3(-0.3, 0.85, -0.45).normalize().multiplyScalar(40).add(target.position), [target]);
  const light = useRef<THREE.SpotLight>(null);
  const sky = useRef<THREE.RectAreaLight>(null);
  useEffect(() => {
    light.current?.shadow.camera.layers.set(STREET_SHADOW_LAYER);
    sky.current?.lookAt(9, STREET.groundY, 5);
  }, []);
  return (
    <>
      <primitive object={target} />
      <spotLight
        ref={light}
        position={pos}
        target={target}
        color="#fff0d6"
        intensity={2.4}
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
      {/* Open sky over the street, looking down at it and across at the house fronts. */}
      <rectAreaLight ref={sky} position={[6, 6, 5]} width={16} height={12} intensity={2.2} color="#e6e8ea" />
    </>
  );
}
