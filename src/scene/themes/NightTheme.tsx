import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Vec2 } from '../../content/types';
import { bounds } from '../../lib/geometry';
import { plaster, woodPlanks } from '../../lib/proceduralTextures';
import { scannedMaterial } from '../../lib/scannedMaterial';
import { outlineGeometry } from '../../lib/uvPlane';
import { useMuseum } from '../../state/store';
import { RoomShell, WallStrip } from '../RoomShell';
import { Fireflies } from './Fireflies';
import { StarDome } from './StarDome';
import type { ThemeProps } from './types';
import { WaterMirror } from './WaterMirror';

const CORNICE = 0.32;
/** How far the vault rises above the wall tops, metres. */
const VAULT_RISE = 1.9;

/**
 * Gallery I, the night hall: deep-blue plaster under an open starry dome, a
 * still pool that mirrors the sky, a slate path around it, a few fireflies
 * over the water, and a bench before The Starry Night.
 */
export function NightTheme({ room }: ThemeProps) {
  const quality = useMuseum((s) => s.quality);
  const { def } = room;

  const materials = useMemo(() => {
    const wallTex = plaster('#3e4f86', 7, 0.16);
    const slateTex = plaster('#4a505e', 13, 0.22);
    return {
      // Scanned plaster relief under deep-blue limewash.
      wall: scannedMaterial('white_plaster_02', { uvTile: 2.5, color: '#3e4f86', useColorMap: false, normalScale: 0.7, aoIntensity: 0.5 }, { map: wallTex.map, roughnessMap: wallTex.roughness }),
      // Blackened steel skirting and door frames.
      steel: new THREE.MeshStandardMaterial({ color: '#15171c', roughness: 0.35, metalness: 0.8 }),
      // Large honed basalt flags: the scanned stone's joints and wear, in a cool near-black.
      slate: scannedMaterial('marble_01', { uvTile: 1.2, color: '#2a2f3a', useColorMap: false, roughness: 0.5, sizeScale: 1.4 }, { map: slateTex.map, roughnessMap: slateTex.roughness, roughness: 0.45, metalness: 0.05 }),
      coping: new THREE.MeshStandardMaterial({ color: '#9b978d', roughness: 0.5 }),
      cornice: new THREE.MeshStandardMaterial({ color: '#33447a', roughness: 0.9 }),
      // Concealed cove light along the top of the walls: a cool glow that melts the wall into the sky.
      cove: new THREE.MeshBasicMaterial({ color: new THREE.Color('#7f9cff').multiplyScalar(0.35), toneMapped: false }),
    };
  }, []);
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);

  const pool = def.blocked?.find((b) => b.kind === 'pool')?.outline;
  const benches = def.blocked?.filter((b) => b.kind === 'bench') ?? [];
  const walkway = useMemo(() => {
    const holes = pool ? [new THREE.Path(pool.map(([x, z]) => new THREE.Vector2(x, -z)))] : [];
    return outlineGeometry(def.polygon, 1.2, holes);
  }, [def.polygon, pool]);
  useEffect(() => () => walkway.dispose(), [walkway]);
  const domeRadius = useMemo(() => Math.max(...def.polygon.map(([x, z]) => Math.hypot(x, z))) + 0.3, [def.polygon]);
  const H = def.wallHeight;
  // A shallow barrel vault across the short span, along the long axis.
  const box = bounds(def.polygon);
  const vault = useMemo(() => ({ length: box.w, span: box.d, rise: VAULT_RISE }), [box.w, box.d]);
  const lunette = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-box.d / 2 - 0.01, 0);
    shape.absellipse(0, 0, box.d / 2 + 0.01, VAULT_RISE + 0.01, Math.PI, 0, true);
    shape.lineTo(-box.d / 2 - 0.01, 0);
    const g = new THREE.ShapeGeometry(shape, 32);
    // Metric UVs for the plaster.
    const uv = g.getAttribute('uv');
    const p = g.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 2.5, p.getY(i) / 2.5);
    return g;
  }, [box.d]);
  useEffect(() => () => lunette.dispose(), [lunette]);

  return (
    <RoomShell
      room={room}
      wallMaterial={materials.wall}
      wallTile={2.5}
      skirting={{ material: materials.steel, height: 0.1 }}
      architrave={{ material: materials.steel, width: 0.08 }}
    >
      <mesh geometry={walkway} material={materials.slate} receiveShadow />
      {pool && <Pool outline={pool} quality={quality} coping={materials.coping} />}

      {/* Cornice with a hidden cove light where wall meets sky. */}
      {room.walls.map((wall) => (
        <group key={wall.index}>
          <WallStrip wall={wall} from={-wall.length / 2} to={wall.length / 2} y={H - CORNICE / 2} height={CORNICE} depth={0.22} material={materials.cornice} profile="cove" />
          <WallStrip wall={wall} from={-wall.length / 2} to={wall.length / 2} y={H + 0.01} height={0.02} depth={0.16} material={materials.cove} />
        </group>
      ))}
      <StarDome radius={domeRadius} baseY={H} vault={vault} swirlPaintingId={def.swirlPaintingId} />
      {/* Lunettes: the end walls carried up under the curve of the vault. */}
      {room.walls
        .filter((w) => Math.abs(w.inward[0]) > 0.99)
        .map((w) => (
          <mesh key={w.index} geometry={lunette} material={materials.wall} position={[w.center[0], H, w.center[1]]} rotation-y={w.facingAngle} receiveShadow />
        ))}

      {pool && <Fireflies area={pool} count={30} />}

      {benches.map((b, i) => {
        const box = bounds(b.outline);
        return <Bench key={i} position={[box.cx, 0, box.cz]} width={box.w} depth={box.d} />;
      })}
    </RoomShell>
  );
}

const POOL_DEPTH = 0.12;
const COPING = 0.3;

/** A shallow sunken pool with a pale stone lip and a faint light line under it. */
function Pool({ outline, quality, coping }: { outline: readonly Vec2[]; quality: string; coping: THREE.Material }) {
  const surface = useMemo(() => outlineGeometry(outline, 4).rotateX(Math.PI / 2), [outline]);
  const glow = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#9db4ff').multiplyScalar(0.3), toneMapped: false }), []);
  useEffect(() => () => (surface.dispose(), glow.dispose()), [surface, glow]);
  const { cx, cz } = bounds(outline);
  const edges = useMemo(
    () =>
      outline.map((a, i) => {
        const b = outline[(i + 1) % outline.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
        const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
        // Local +z of the edge group is (sin(−angle)·…); pick the side away from the pool centre.
        const lz: Vec2 = [Math.sin(-angle), Math.cos(-angle)];
        const out = (mid[0] - cx) * lz[0] + (mid[1] - cz) * lz[1] > 0 ? 1 : -1;
        return { mid, len, angle, out };
      }),
    [outline, cx, cz],
  );
  return (
    <group>
      {/* Water sits below the path; Reflector wants its plane in local XY, so the group lays it flat. */}
      <group position-y={-POOL_DEPTH * 0.6} rotation-x={-Math.PI / 2}>
        {quality === 'high' ? (
          <WaterMirror geometry={surface} />
        ) : (
          <mesh geometry={surface}>
            <meshStandardMaterial color="#060a16" roughness={0.08} metalness={0.8} />
          </mesh>
        )}
      </group>
      {edges.map((e, i) => (
        <group key={i} position={[e.mid[0], 0, e.mid[1]]} rotation-y={-e.angle}>
          <mesh position={[0, -POOL_DEPTH / 2, 0]} material={coping}>
            <boxGeometry args={[e.len, POOL_DEPTH, 0.02]} />
          </mesh>
          {/* Stone lip, overhanging the water by 6 cm. */}
          <mesh position={[0, 0.025, e.out * (COPING / 2 - 0.06)]} material={coping} castShadow receiveShadow>
            <boxGeometry args={[e.len + (COPING - 0.06) * 2, 0.05, COPING]} />
          </mesh>
          {/* Light line tucked under the lip: tall enough not to alias into a sawtooth at a distance. */}
          <mesh position={[0, -0.03, -e.out * 0.045]} material={glow}>
            <boxGeometry args={[e.len, 0.035, 0.01]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** A solid oak slab bench on blackened steel legs. */
function Bench({ position, width, depth }: { position: [number, number, number]; width: number; depth: number }) {
  const material = useMemo(() => {
    const tex = woodPlanks('#7a5a3e', 31, 3);
    return scannedMaterial('oak_veneer_01', { uvTile: width, roughness: 0.75 }, { map: tex.map, roughnessMap: tex.roughness, roughness: 0.7 });
  }, []);
  const legMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#15171c', roughness: 0.35, metalness: 0.8 }), []);
  useEffect(() => () => (material.dispose(), legMaterial.dispose()), [material, legMaterial]);
  return (
    <group position={position}>
      <mesh position-y={0.42} material={material} castShadow receiveShadow>
        <boxGeometry args={[width, 0.07, depth]} />
      </mesh>
      {[-width / 2 + 0.18, width / 2 - 0.18].map((x) => (
        <mesh key={x} position={[x, 0.195, 0]} material={legMaterial} castShadow>
          <boxGeometry args={[0.06, 0.39, depth - 0.08]} />
        </mesh>
      ))}
    </group>
  );
}
