import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { DECKS, LAGOON, STATIONS } from '../../../content/rooms/ukiyo';
import { FarWorld, SEA, seaMaterial } from './FarWorld';
import { Gatehouse } from './Gatehouse';
import { Deck, Landing } from './Landing';
import { blendLook } from './look';
import { PRINT_LIGHT, printMaterial } from './printMaterial';
import { ScrollMount } from './ScrollMount';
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
      <WaveStation />
      <PlumIsland />
      <GreatBridge />
      <PrintStands room={room} />
      {STATIONS.filter((s) => s.id !== 'A').map((s) => (
        <mesh key={s.id} material={STEP} position={[s.at[0], 0.02, s.at[1]]} scale={[1, 1, 0.82]}>
          <cylinderGeometry args={[0.36, 0.38, 0.05, 10]} />
        </mesh>
      ))}
      {overview}
    </group>
  );
}

// ---------------------------------------------------------------------------
// The walkable world.

const STEP = printMaterial({ color: '#a7a394', shade: '#767b80' });
const railWood = printMaterial({ color: '#6b5038', shade: '#4a382a', grain: 0.6, grainAxis: 'z', grainScale: 14 });
const darkWood = printMaterial({ color: '#4a3424' });
const earth = printMaterial({ color: '#c9b083', shade: '#94815f' });
const roof = printMaterial({ color: '#5f6a76', shade: '#3e4856' });

function Slab({ rect, top = 0, material, depth = 0.7 }: { rect: readonly [number, number, number, number]; top?: number; material: THREE.Material; depth?: number }) {
  const [x0, z0, x1, z1] = rect;
  return (
    <mesh material={material} position={[(x0 + x1) / 2, top - depth / 2, (z0 + z1) / 2]} receiveShadow castShadow>
      <boxGeometry args={[x1 - x0, depth, z1 - z0]} />
    </mesh>
  );
}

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
      {/* Two small boats moored in the lagoon (skeleton). */}
      {[
        [-5, -14, 0.3],
        [-1.5, -27, -0.5],
      ].map(([x, z, r], i) => (
        <mesh key={i} material={darkWood} position={[x, SEA + 0.2, z]} rotation-y={r}>
          <boxGeometry args={[1.1, 0.4, 4.2]} />
        </mesh>
      ))}
    </group>
  );
}

/** Every deck but the landing's (Landing draws that one with its props); the island is earth. */
function Decks() {
  return (
    <group>
      {Object.entries(DECKS).map(([id, rect]) =>
        id === 'island' ? <Slab key={id} rect={rect} material={earth} depth={1.2} /> : id === 'landing' ? null : <Deck key={id} rect={rect} />,
      )}
    </group>
  );
}

/** The Great Wave, frozen as it breaks over the outer sea, west of the pier; three boats in its trough. */
function WaveStation() {
  const water = useMemo(() => printMaterial({ color: '#24497f', side: THREE.DoubleSide }), []);
  const foam = useMemo(() => printMaterial({ color: '#efe9d8' }), []);
  // The wave's side profile, as Hokusai drew it (x toward the landing, y up, metres): a long back rising out
  // of the sea to the crest, the lip curling over and hooking down, the hollow of the barrel under it.
  const geometry = useMemo(() => {
    const p = new THREE.Shape();
    const pts: [number, number][] = [
      [-16, -1], [-9, 3], [-4, 8], [0, 11.5], [4, 12.2], [7.5, 10.3], [8.6, 7.4], [7.2, 5.1],
      [6.3, 7.4], [4.6, 8.8], [2.2, 8.5], [0.6, 6.4], [0.9, 3], [3, 0.4], [6, -1],
    ];
    p.moveTo(...pts[0]);
    pts.slice(1).forEach(([x, y]) => p.lineTo(x, y));
    p.closePath();
    const g = new THREE.ExtrudeGeometry(p, { depth: 15, bevelEnabled: false });
    g.computeVertexNormals();
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group>
      <group position={[-25, SEA, -42]} rotation-y={0.25}>
        <mesh geometry={geometry} material={water} />
        {/* Foam along the lip: the claws, for now one white bar. */}
        <mesh material={foam} position={[7.6, 6.2 - SEA * 0, 7.5]}>
          <boxGeometry args={[0.9, 1.2, 15]} />
        </mesh>
      </group>
      {/* Oshiokuri boats, long and low, in the trough. */}
      {[
        [-15.6, -28.5, 0.1],
        [-16.8, -32.8, 0.05],
        [-17.6, -37.2, 0],
      ].map(([x, z, r], i) => (
        <mesh key={i} material={darkWood} position={[x, SEA + 0.25, z]} rotation-y={r}>
          <boxGeometry args={[1.3, 0.5, 7.5]} />
        </mesh>
      ))}
    </group>
  );
}

function PlumIsland() {
  const trunk = useMemo(() => printMaterial({ color: '#2d211a' }), []);
  const blossom = useMemo(() => printMaterial({ color: '#f4e9ea' }), []);
  const pink = useMemo(() => printMaterial({ color: '#e6b3b8' }), []);
  const trees: [number, number, number][] = [
    [-11, -37, 1],
    [-8, -43, 0.9],
    [-1, -36.5, 1.1],
    [6.5, -38, 1],
    [-12, -44.5, 0.8],
    [2, -44.8, 0.9],
  ];
  return (
    <group>
      {trees.map(([x, z, s], i) => (
        <group key={i} position={[x, 0, z]} scale={s}>
          <mesh material={trunk} position-y={1}>
            <cylinderGeometry args={[0.12, 0.18, 2]} />
          </mesh>
          <mesh material={i % 2 ? pink : blossom} position-y={2.4}>
            <sphereGeometry args={[1.3, 12, 8]} />
          </mesh>
        </group>
      ))}
      {/* The reclining-dragon plum: a great trunk crawling along the ground, right across the path. */}
      <group position={[-1.5, 0, -40.5]}>
        <mesh material={trunk} position={[0, 0.9, 0]} rotation-z={Math.PI / 2 - 0.25} rotation-y={0.4}>
          <cylinderGeometry args={[0.22, 0.42, 6.5]} />
        </mesh>
        <mesh material={trunk} position={[2.4, 2.2, 0.6]} rotation-z={-0.5}>
          <cylinderGeometry args={[0.1, 0.2, 3]} />
        </mesh>
        {[
          [-2.5, 1.6, 0.3],
          [0.5, 2.0, -0.5],
          [3.0, 3.4, 0.8],
        ].map(([x, y, z], i) => (
          <mesh key={i} material={blossom} position={[x, y, z]}>
            <sphereGeometry args={[0.9, 10, 8]} />
          </mesh>
        ))}
      </group>
      {/* Bamboo fence behind the old plum, with the blossom-viewers beyond it. */}
      <mesh material={darkWood} position={[-3, 0.6, -43]}>
        <boxGeometry args={[10, 1.2, 0.08]} />
      </mesh>
      {[-6, -3.5, -1].map((x) => (
        <mesh key={x} position={[x, 0.85, -44]}>
          <capsuleGeometry args={[0.22, 1.1, 4, 8]} />
          <primitive object={printMaterial({ color: '#6b6f8a' })} attach="material" />
        </mesh>
      ))}
      <group position={[5.75, 0, -44]}>
        <mesh material={darkWood} position-y={1.2}>
          <boxGeometry args={[3.5, 2.4, 3]} />
        </mesh>
        <mesh material={roof} position-y={2.9} rotation-y={Math.PI / 4}>
          <coneGeometry args={[2.9, 1.2, 4]} />
        </mesh>
      </group>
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
      {[-40, -32, -24, -16, -8].map((z) => (
        <mesh key={z} material={shore} position={[29.5, 2.2, z]}>
          <sphereGeometry args={[1.6, 10, 8]} />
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
