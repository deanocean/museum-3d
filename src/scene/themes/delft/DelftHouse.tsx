import { useMemo } from 'react';
import { useMuseum } from '../../../state/store';
import * as THREE from 'three';
import { FOOTPRINTS, KITCHEN_DOOR } from '../../../content/rooms/figurative';
import type { Vec2 } from '../../../content/types';
import { scannedMaterial } from '../../../lib/scannedMaterial';
import { outlineGeometry } from '../../../lib/uvPlane';
import type { ThemeProps } from '../types';
import { Kitchen } from './Kitchen';
import { BeamedCeiling, CrossWindow, Curtain, PaintingBehind, WindowGlow, faceOf, Footprint, PictureFrameDoor, Reveal, WallFace, WallGroup, type Opening } from './parts';
import { Chandelier } from './Chandelier';
import { Sunbeams, type WindowRect } from './Sunbeams';
import { HallFurniture } from './HallFurniture';
import { Decor } from './Decor';
import { MARBLE_SQUARE, marbleChecker, marbleRoughness, outsideView } from './textures';

/** Height of the front hall and of the kitchen, metres. */
export const HALL_HEIGHT = 4.2;
export const KITCHEN_HEIGHT = 3.2;
/** Thickness drawn for outside walls at their openings. */
const WALL_DEPTH = 0.32;

/** The sun: high in the south and a little east, so it slants in through the south windows toward the back walls. */
export const SUN_DIR = new THREE.Vector3(0.25, 0.68, 0.72).normalize();

/** Frame openings on the hall walls: [wall index, offset] → size of the painting's frame. */
const FRAMES = {
  courtyard: { wall: 0, o: { offset: 0, width: 1.8, bottom: 0, top: 2.2 } as Opening },
  street: { wall: 1, o: { offset: 0, width: 1.8, bottom: 0, top: 2.22 } as Opening },
};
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
  const { placement, walls } = room;
  const m = useDelftMaterials();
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
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <mesh geometry={floor.geo} material={floor.mat} receiveShadow />

      {/* Hall walls. */}
      <WallFace wall={walls[0]} height={HALL_HEIGHT} material={m.plaster} />
      <WallFace wall={walls[1]} height={HALL_HEIGHT} material={m.plaster} />
      <WallFace wall={walls[2]} height={HALL_HEIGHT} material={m.plaster} openings={[{ offset: 0, width: 2.6, bottom: 0, top: 3.8 }, ...HALL_WINDOWS]} />
      <WallFace wall={walls[3]} height={HALL_HEIGHT} material={m.plaster} />
      <WallFace wall={walls[7]} height={HALL_HEIGHT} material={m.plaster} />
      <WallFace wall={hallFace} height={HALL_HEIGHT} material={m.plaster} openings={[kitchenDoor]} />

      {/* Black marble skirting round the hall, broken at the doors. */}
      <Skirting wall={walls[0]} material={m.blackMarble} gaps={[]} />
      <Skirting wall={walls[1]} material={m.blackMarble} gaps={[]} />
      <Skirting wall={walls[2]} material={m.blackMarble} gaps={[{ offset: 0, width: 2.6 }]} />
      <Skirting wall={walls[3]} material={m.blackMarble} gaps={[]} />
      <Skirting wall={walls[7]} material={m.blackMarble} gaps={[]} />
      <Skirting wall={hallFace} material={m.blackMarble} gaps={[{ offset: kitchenDoor.offset, width: kitchenDoor.width + 0.6 }]} />

      {/* Street windows either side of the front door, and the door's own deep reveal. */}
      <WallGroup wall={walls[2]}>
        {HALL_WINDOWS.map((o, i) => (
          <group key={i}>
            <Reveal o={o} depth={WALL_DEPTH} material={m.plaster} />
            <CrossWindow o={o} depth={WALL_DEPTH} oak={m.oak} brightness={2.6} />
            <WindowGlow o={o} intensity={9} />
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
        <PaintingBehind id="delft-courtyard" o={FRAMES.courtyard.o} />
        <Curtain o={FRAMES.courtyard.o} color="#3f5136" />
      </WallGroup>
      <WallGroup wall={walls[FRAMES.street.wall]}>
        <PictureFrameDoor o={FRAMES.street.o} ebony={m.ebony} ripple={m.ebonyRipple} gilt={m.gilt} />
        <PaintingBehind id="little-street" o={FRAMES.street.o} />
        <Curtain o={FRAMES.street.o} color="#3f5136" />
      </WallGroup>

      <WallGroup wall={walls[2]}>
        <DaylightBeyond o={{ offset: 0, width: 2.6, bottom: 0, top: 3.8 }} roomId={room.def.id} />
        <WindowGlow o={{ offset: 0, width: 2.6, bottom: 0, top: 3.8 }} intensity={3.5} color="#fff0d8" />
        {/* The two leaves of the front door, standing open into the hall. */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 1.3, 0, 0.03]} rotation-y={side * -1.15}>
            <mesh position={[-side * 0.64, 1.88, 0]} material={m.oak} castShadow receiveShadow>
              <boxGeometry args={[1.26, 3.74, 0.07]} />
            </mesh>
            {[0.6, 1.9, 3.2].map((y) => (
              <mesh key={y} position={[-side * 0.64, y, 0.045]} material={m.beam} castShadow>
                <boxGeometry args={[1.1, 0.08, 0.02]} />
              </mesh>
            ))}
          </group>
        ))}
      </WallGroup>

      <BeamedCeiling x0={-4} x1={4} z0={1} z1={9} y={HALL_HEIGHT} spacing={0.95} beam={m.beam} plaster={m.plaster} />
      <Chandelier position={[0, HALL_HEIGHT, 5]} brass={m.brass} />

      {Object.entries(FOOTPRINTS).map(([id, f]) => (
        <Footprint key={id} at={f.at} yaw={f.yaw} brass={m.wornBrass} />
      ))}

      <HallFurniture oak={m.oak} brass={m.brass} />
      <Decor oak={m.oak} ebony={m.ebony} brass={m.brass} />
      <Kitchen room={room} materials={m} />
      <Sun />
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
        <mesh key={a} position={[(a + b) / 2, 0.07, 0.012]} material={material} receiveShadow castShadow>
          <boxGeometry args={[b - a, 0.14, 0.024]} />
        </mesh>
      ))}
    </WallGroup>
  );
}

/** Noon sun over the whole house, its shadow box fitted to hall and kitchen. */
function Sun() {
  const target = useMemo(() => {
    const t = new THREE.Object3D();
    t.position.set(-1.9, 0, 5);
    return t;
  }, []);
  const pos = useMemo(() => SUN_DIR.clone().multiplyScalar(16).add(target.position), [target]);
  return (
    <>
      <primitive object={target} />
      <directionalLight
        position={pos}
        target={target}
        color="#fff1d8"
        intensity={2.6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-camera-near={1}
        shadow-camera-far={34}
      />
    </>
  );
}

/**
 * The way out: daylight filling the front door, as in de Hooch's open
 * doorways. Shown only while the visitor is in the house (the passage
 * behind it is hidden then); once they step into it the passage appears.
 */
function DaylightBeyond({ o, roomId }: { o: Opening; roomId: string }) {
  const shown = useMuseum((s) => s.isolatedShown === roomId);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: outsideView('door'), color: new THREE.Color(1.45, 1.42, 1.35) }), []);
  return (
    <mesh visible={shown} position={[o.offset, 3.2, -3.4]} material={mat}>
      <planeGeometry args={[12, 9]} />
    </mesh>
  );
}
