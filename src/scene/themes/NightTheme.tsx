import { Sparkles } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import { bounds } from '../../lib/geometry';
import { plaster, woodPlanks } from '../../lib/proceduralTextures';
import { outlineGeometry } from '../../lib/uvPlane';
import { useMuseum } from '../../state/store';
import type { SpotSettings } from '../Painting';
import { RoomShell } from '../RoomShell';
import type { ThemeProps } from './types';
import { StarDome } from './StarDome';
import { WaterMirror } from './WaterMirror';

// Lights hide in the rim of the dome, so no fixtures are drawn.
export const NIGHT_SPOT: SpotSettings = { color: '#ffdcae', intensity: 34, distance: 2.2, height: 4.4, fixture: false };

/**
 * Gallery I: deep-blue plaster under an open starry dome, a floor of still
 * black water that mirrors the stars and the paintings, fireflies, and a
 * bench before The Starry Night.
 */
export function NightTheme({ room }: ThemeProps) {
  const quality = useMuseum((s) => s.quality);
  const { def } = room;

  const materials = useMemo(() => {
    const wallTex = plaster('#3e4f86', 7, 0.16);
    return {
      wall: new THREE.MeshStandardMaterial({ map: wallTex.map, roughnessMap: wallTex.roughness, roughness: 1 }),
      skirting: new THREE.MeshStandardMaterial({ color: '#0b0f1c', roughness: 0.35 }),
      architrave: new THREE.MeshStandardMaterial({ color: '#121931', roughness: 0.5 }),
      slate: (() => {
        const t = plaster('#4a505e', 13, 0.22);
        t.map.repeat.set(1, 1);
        return new THREE.MeshStandardMaterial({ map: t.map, roughnessMap: t.roughness, roughness: 0.55, metalness: 0.05 });
      })(),
      coping: new THREE.MeshStandardMaterial({ color: '#3a3d45', roughness: 0.35 }),
    };
  }, []);
  const pool = def.blocked?.find((b) => b.kind === 'pool')?.outline;
  const benches = def.blocked?.filter((b) => b.kind === 'bench') ?? [];
  const walkway = useMemo(() => {
    const holes = pool ? [new THREE.Path(pool.map(([x, z]) => new THREE.Vector2(x, -z)))] : [];
    return outlineGeometry(def.polygon, 1.2, holes);
  }, [def.polygon, pool]);

  // Dome must cover the room's corners.
  const domeRadius = useMemo(() => Math.max(...def.polygon.map(([x, z]) => Math.hypot(x, z))) + 0.3, [def.polygon]);
  const [minX, maxX, minZ, maxZ] = useMemo(() => {
    const xs = def.polygon.map((p) => p[0]);
    const zs = def.polygon.map((p) => p[1]);
    return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  }, [def.polygon]);

  return (
    <RoomShell
      room={room}
      wallMaterial={materials.wall}
      wallTile={2.5}
      skirting={{ material: materials.skirting, height: 0.14 }}
      architrave={{ material: materials.architrave, width: 0.16 }}
    >
      {/* Stone path around the pool */}
      <mesh geometry={walkway} material={materials.slate} receiveShadow />
      {pool && <Pool outline={pool} quality={quality} coping={materials.coping} />}

      <StarDome radius={domeRadius} baseY={def.wallHeight} swirlPaintingId="starry-night" />

      <Sparkles
        count={70}
        scale={[maxX - minX - 1.5, 2.6, maxZ - minZ - 1.5]}
        position={[(minX + maxX) / 2, 1.6, (minZ + maxZ) / 2]}
        size={2.4}
        speed={0.18}
        opacity={0.85}
        color="#ffd27a"
        noise={1.2}
      />

      {benches.map((b, i) => {
        const box = bounds(b.outline);
        return <Bench key={i} position={[box.cx, 0, box.cz]} width={box.w} depth={box.d} />;
      })}

      {/* Moonlight from the dome, and a faint sky fill so the walls read as deep blue, not void. */}
      <directionalLight color="#a9bcff" intensity={1.3} position={[-4, 10, 3]} />
      <hemisphereLight color="#7d93d9" groundColor="#0a1020" intensity={0.7} />
    </RoomShell>
  );
}

const POOL_DEPTH = 0.1;
const COPING = 0.14;

/** A shallow sunken pool with a stone lip; its surface mirrors the dome. */
function Pool({ outline, quality, coping }: { outline: readonly (readonly [number, number])[]; quality: string; coping: THREE.Material }) {
  const surface = useMemo(() => outlineGeometry(outline, 4).rotateX(Math.PI / 2), [outline]);
  const edges = useMemo(
    () =>
      outline.map((a, i) => {
        const b = outline[(i + 1) % outline.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const, len, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
      }),
    [outline],
  );
  return (
    <group>
      {/* Water sits a little below the path; the surface plane is laid back into XY for Reflector. */}
      <group position-y={-POOL_DEPTH * 0.6} rotation-x={-Math.PI / 2}>
        {quality === 'high' ? (
          <WaterMirror geometry={surface} />
        ) : (
          <mesh geometry={surface}>
            <meshStandardMaterial color="#0a1124" roughness={0.1} metalness={0.7} />
          </mesh>
        )}
      </group>
      {edges.map((e, i) => (
        <group key={i} position={[e.mid[0], 0, e.mid[1]]} rotation-y={-e.angle}>
          {/* Inner side wall of the pool */}
          <mesh position={[0, -POOL_DEPTH / 2, 0]} material={coping}>
            <boxGeometry args={[e.len, POOL_DEPTH, 0.02]} />
          </mesh>
          {/* Stone lip */}
          <mesh position={[0, 0.02, 0]} material={coping} castShadow receiveShadow>
            <boxGeometry args={[e.len + COPING, 0.04, COPING]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** A plain gallery bench in dark oak. */
function Bench({ position, width, depth }: { position: [number, number, number]; width: number; depth: number }) {
  const material = useMemo(() => {
    const tex = woodPlanks('#3b2a1e', 31, 3);
    return new THREE.MeshStandardMaterial({ map: tex.map, roughnessMap: tex.roughness, roughness: 0.8 });
  }, []);
  const legMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.4, metalness: 0.7 }), []);
  return (
    <group position={position}>
      <mesh position-y={0.44} material={material} castShadow receiveShadow>
        <boxGeometry args={[width, 0.06, depth]} />
      </mesh>
      {[-width / 2 + 0.15, width / 2 - 0.15].map((x) => (
        <mesh key={x} position={[x, 0.205, 0]} material={legMaterial} castShadow>
          <boxGeometry args={[0.05, 0.41, depth - 0.06]} />
        </mesh>
      ))}
    </group>
  );
}
