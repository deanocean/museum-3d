import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { Claws } from './Claws';
import { ambience } from '../../../audio/ambience';
import { DECKS, LAGOON, STATIONS, bridgeY } from '../../../content/rooms/ukiyo';
import { Blossom } from './Blossom';
import { FarWorld, SEA, seaMaterial } from './FarWorld';
import { Gatehouse } from './Gatehouse';
import { Deck, FlatStone, Ferry, Landing } from './Landing';
import { LOOK, SURF, blendLook } from './look';
import { PRINT_LIGHT } from './printMaterial';
import { ScrollMount } from './ScrollMount';
import { FallingPetals, UkiyoModels } from './models';
import { PlumHaze } from './PlumHaze';
import { Spray } from './Spray';
import { SuddenShower } from './SuddenShower';
import type { Vec2 } from '../../../content/types';
import { toLocal } from '../../../lib/geometry';
import { useMuseum } from '../../../state/store';
import { WORLD } from '../../../world/world';
import { PRINT_MIST } from '../../post/Woodblock';
import type { ThemeProps } from '../types';

/**
 * Gallery II, the floating world: a woodblock print one walks into. Flat
 * colour from carved blocks (printMaterial), ink lines and paper from the
 * screen pass (post/Woodblock), a sky and sea wiped in bokashi and Fuji on
 * the horizon (FarWorld), all following the station nearest the visitor
 * (look.ts). The landing is Landing.tsx, the rollers off the wave pier are the
 * sea's own (swell.ts, FarWorld, Spray), the plum island and the great bridge
 * come from Blender (models.tsx, scripts/blender/ukiyo.py) with the grove
 * behind the garden painted (PlumHaze), and the shower on the bridge and the
 * far bank are SuddenShower.
 */

/** Where the sun stands for every print, room-local (morning, from the south-east, high). */
const SUN_LOCAL = new THREE.Vector3(0.55, 0.75, 0.38).normalize();

export function UkiyoTheme({ room }: ThemeProps) {
  const { def, placement } = room;
  const eye = useRef<Vec2>([0, -2]);
  const overview = useOverview();

  useEffect(() => {
    PRINT_LIGHT.value.copy(SUN_LOCAL).applyAxisAngle(new THREE.Vector3(0, 1, 0), placement.rotation);
  }, [placement.rotation]);

  useFrame(({ camera }, delta) => {
    PRINT_MIST.value = LOOK.mist.value;
    const s = useMuseum.getState();
    const inside = s.insideRoom && s.currentRoomId === def.id;
    eye.current = toLocal([camera.position.x, camera.position.z], placement);
    blendLook(inside ? eye.current : STATIONS[0].at, inside ? 1 - Math.exp(-delta * 1.5) : 1);
    if (inside) ambience.setFloatingWorld(LOOK.storm.value, SURF.value, eye.current[1] < DECKS.island[3]);
  });

  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      {/* For the few lit materials (the prints' own paper). */}
      <directionalLight position={[30, 40, 10]} intensity={1.4} />
      <hemisphereLight args={['#f3ead4', '#2a4a74', 1.1]} />

      <FarWorld eye={eye} />
      <Lagoon />
      <Decks />
      <Gatehouse />
      <Landing />
      <UkiyoModels />
      <FallingPetals />
      <Blossom />
      <PlumHaze />
      <SuddenShower />
      <Claws />
      <Spray />
      <PrintStands room={room} />
      {STATIONS.map((s, i) => (
        <group key={s.id} position-y={s.id === 'B' ? bridgeY(s.at[1]) : 0}>
          <FlatStone at={s.at} turn={0.7 * i + 0.2} />
        </group>
      ))}
      {overview}
    </group>
  );
}

// ---------------------------------------------------------------------------
// The walkable world.

const SHOAL = new THREE.Color('#8fc0dc');

/** The water inside the loop: shallower and paler than the open sea, the same wave lines, finer. */
function Lagoon() {
  const [x0, z0, x1, z1] = LAGOON;
  const water = useMemo(() => seaMaterial({ near: '#3b76b2', far: '#2c62a0', row: 0.75, farDist: 30 }), []);
  useEffect(() => () => water.dispose(), [water]);
  useFrame(({ camera }, dt) => {
    water.uniforms.uEye.value.copy(camera.position);
    water.uniforms.uTime.value += dt;
    // Shallower than the open sea, and paler, whatever its colour is at this station.
    water.uniforms.uNear.value.copy(LOOK.seaNear).lerp(SHOAL, 0.12);
    water.uniforms.uFar.value.copy(LOOK.seaNear).lerp(LOOK.seaFar, LOOK.storm.value * 0.7);
  });
  return (
    <group>
      <mesh material={water} rotation-x={-Math.PI / 2} position={[(x0 + x1) / 2, SEA + 0.02, (z0 + z1) / 2]}>
        <planeGeometry args={[x1 - x0, z1 - z0, 8, 16]} />
      </mesh>
      {/* Two small boats moored in the lagoon. */}
      <Ferry at={[-5, -14]} heading={0.3} scale={0.6} />
      <Ferry at={[-1.5, -27]} heading={-0.5} scale={0.6} />
    </group>
  );
}

/** The west side's decks (the landing draws its own with its props; the island and the bridge are modelled in Blender, models.tsx). */
function Decks() {
  return (
    <group>
      {Object.entries(DECKS).map(([id, rect]) =>
        id === 'walkWest' || id === 'boardwalk' || id === 'wavePier' ? <Deck key={id} rect={rect} /> : null,
      )}
    </group>
  );
}

/** Each print mounted as a hanging scroll on its stand. */
function PrintStands({ room }: ThemeProps) {
  const placed = WORLD.paintings.filter((p) => p.roomId === room.def.id);
  return (
    <group>
      {room.def.paintings.map((p) => {
        const e = p.easel!;
        const w = placed.find((q) => q.painting.id === p.paintingId)!;
        // The bridge's stand is up on the arch.
        const ground = p.paintingId === 'sudden-shower' ? bridgeY(e.at[1]) : 0;
        return (
          <group key={p.paintingId} position={[e.at[0], ground, e.at[1]]} rotation-y={e.yaw}>
            <ScrollMount width={w.widthM} height={w.heightM} centreY={w.position[1] - ground} />
          </group>
        );
      })}
    </group>
  );
}

// ---------------------------------------------------------------------------

/** ?debug only: window.__ukiyo.overview(x, y, z, tx, tz) puts the camera up in the air (room-local), off() lets go. */
function useOverview(): ReactNode {
  return <Overview />;
}

function Overview() {
  const view = useRef<{ from: THREE.Vector3; to: THREE.Vector3 } | null>(null);
  const group = useRef<THREE.Group>(null);
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('debug')) return;
    (window as unknown as { __ukiyo: unknown }).__ukiyo = {
      overview(x: number, y: number, z: number, tx: number, tz: number) {
        view.current = { from: new THREE.Vector3(x, y, z), to: new THREE.Vector3(tx, 0, tz) };
      },
      off() {
        view.current = null;
      },
    };
  }, []);
  // After the player has placed the camera, before the frame is drawn (the composer draws at priority 1).
  useFrame(({ camera }) => {
    const v = view.current;
    const g = group.current;
    if (!v || !g) return;
    camera.position.copy(g.localToWorld(v.from.clone()));
    camera.lookAt(g.localToWorld(v.to.clone()));
  }, 0.5);
  return <group ref={group} />;
}
