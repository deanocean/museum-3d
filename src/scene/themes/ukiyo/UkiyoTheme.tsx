import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { DECKS, LAGOON, STATIONS } from '../../../content/rooms/ukiyo';
import { FarWorld, SEA, seaMaterial } from './FarWorld';
import { Gatehouse } from './Gatehouse';
import { Deck, FlatStone, Ferry, Landing } from './Landing';
import { blendLook } from './look';
import { PRINT_LIGHT, printMaterial } from './printMaterial';
import { ScrollMount } from './ScrollMount';
import { FallingPetals, UkiyoModels } from './models';
import { GreatWave } from './GreatWave';
import { PlumHaze } from './PlumHaze';
import type { Vec2 } from '../../../content/types';
import { toLocal } from '../../../lib/geometry';
import { useMuseum } from '../../../state/store';
import { WORLD } from '../../../world/world';
import type { ThemeProps } from '../types';

/**
 * Gallery II, the floating world: a woodblock print one walks into. Flat
 * colour from carved blocks (printMaterial), ink lines and paper from the
 * screen pass (post/Woodblock), a sky and sea wiped in bokashi and Fuji on
 * the horizon (FarWorld), all following the station nearest the visitor
 * (look.ts). Station A, the landing, is finished; the wave pier, the plum
 * island and the great bridge are still skeleton blocks with name cards.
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
    const s = useMuseum.getState();
    const inside = s.insideRoom && s.currentRoomId === def.id;
    eye.current = toLocal([camera.position.x, camera.position.z], placement);
    blendLook(inside ? eye.current : STATIONS[0].at, inside ? 1 - Math.exp(-delta * 1.5) : 1);
  });

  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      {/* Only the prints' skeleton stand-ins still use lit materials. */}
      <directionalLight position={[30, 40, 10]} intensity={1.4} />
      <hemisphereLight args={['#f3ead4', '#2a4a74', 1.1]} />

      <FarWorld eye={eye} />
      <Lagoon />
      <Decks />
      <Gatehouse />
      <Landing />
      <UkiyoModels />
      <GreatWave />
      <FallingPetals />
      <PlumHaze />
      <GreatBridge />
      <PrintStands room={room} />
      {STATIONS.map((s, i) => (
        <FlatStone key={s.id} at={s.at} turn={0.7 * i + 0.2} />
      ))}
      {overview}
    </group>
  );
}

// ---------------------------------------------------------------------------
// The walkable world.

const railWood = printMaterial({ color: '#6b5038', shade: '#4a382a', grain: 0.6, grainAxis: 'z', grainScale: 14 });
const darkWood = printMaterial({ color: '#4a3424' });

/** The water inside the loop: shallower and paler than the open sea, the same wave lines, finer. */
function Lagoon() {
  const [x0, z0, x1, z1] = LAGOON;
  const water = useMemo(() => seaMaterial({ near: '#3b76b2', far: '#2c62a0', line: '#7aa7d0', row: 0.75, farDist: 30 }), []);
  useEffect(() => () => water.dispose(), [water]);
  useFrame(({ camera }, dt) => {
    water.uniforms.uEye.value.copy(camera.position);
    water.uniforms.uTime.value += dt;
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

/** Every deck but the landing's (Landing draws that one with its props) and the island (modelled in Blender, models.tsx). */
function Decks() {
  return (
    <group>
      {Object.entries(DECKS).map(([id, rect]) =>
        id === 'island' || id === 'landing' ? null : <Deck key={id} rect={rect} />,
      )}
    </group>
  );
}

/** The great bridge (Shin-Ōhashi) back to the landing, under a sudden shower; the far shore of Atake to the east. */
function GreatBridge() {
  const shore = useMemo(() => printMaterial({ color: '#45524a' }), []);
  return (
    <group>
      {/* Railings, open at the bay: posts, a top rail and a mid rail (the bridge itself comes with its station). */}
      {[
        [2.55, -34, -7],
        [5.45, -34, -23],
        [5.45, -17, -7],
        [7.45, -23, -17],
      ].map(([x, z0, z1], i) => (
        <group key={i}>
          {[0.95, 0.5].map((y) => (
            <mesh key={y} material={railWood} position={[x, y, (z0 + z1) / 2]}>
              <boxGeometry args={[0.1, y > 0.9 ? 0.1 : 0.06, z1 - z0]} />
            </mesh>
          ))}
          {Array.from({ length: Math.round((z1 - z0) / 1.8) + 1 }, (_, k) => z0 + ((z1 - z0) * k) / Math.round((z1 - z0) / 1.8)).map((z) => (
            <mesh key={z} material={railWood} position={[x, 0.5, z]}>
              <boxGeometry args={[0.12, 1.0, 0.12]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Piers under the bridge. */}
      {Array.from({ length: 7 }, (_, i) => -10 - i * 4).map((z) => (
        <mesh key={z} material={darkWood} position={[4, SEA / 2 - 0.25, z]}>
          <boxGeometry args={[3.2, 1.2, 0.3]} />
        </mesh>
      ))}
      {/* The far shore of Atake: a low dark band with trees, grey in the rain. */}
      <mesh material={shore} position={[30, SEA + 0.6, -24]}>
        <boxGeometry args={[6, 1.2, 44]} />
      </mesh>
      {/* Its trees, low and wide in the distance (the shore itself comes with the bridge's station). */}
      {[-40, -32, -24, -16, -8].map((z) => (
        <mesh key={z} material={shore} position={[29.5, 1.0, z]} scale={[1.4, 0.42, 2.6]}>
          <sphereGeometry args={[1.6, 14, 8]} />
        </mesh>
      ))}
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
        return (
          <group key={p.paintingId} position={[e.at[0], 0, e.at[1]]} rotation-y={e.yaw}>
            <ScrollMount width={w.widthM} height={w.heightM} centreY={w.position[1]} />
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
