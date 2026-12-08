import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { bounds, pointOnWall, type Wall } from '../../lib/geometry';
import { woodPlanks } from '../../lib/proceduralTextures';
import { scannedMaterial } from '../../lib/scannedMaterial';
import { useMuseum } from '../../state/store';
import { WORLD, solidSpans } from '../../world/world';
import { WallStrip } from '../RoomShell';
import { Fireflies } from './Fireflies';
import { StarDome } from './StarDome';
import type { ThemeProps } from './types';
import { WaterMirror } from './WaterMirror';

/** Radius of the sky and of the water that mirrors it, metres (inside the camera's far plane). */
const SKY_RADIUS = 60;
/** The cut in the water south of the gate, sized to clear the passage and the lobby. */
const CUT_HALF_WIDTH = 11;
const CUT_DEPTH = 22;
/** The gate the passage opens through: a slim slab just wider than its opening. */
const GATE = { side: 0.45, above: 0.5, thickness: 0.22 };

/**
 * Gallery I, the night hall: no walls and no roof. The visitor stands on
 * still black water under a sky that reaches the horizon all round and is
 * mirrored underfoot. The paintings float at the rim of the octagon, each in
 * its own light; a faint line of light on the water marks the rim.
 */
export function NightTheme({ room }: ThemeProps) {
  const quality = useMuseum((s) => s.quality);
  const { def, placement } = room;

  const materials = useMemo(
    () => ({
      // Honed black basalt for the gate.
      stele: new THREE.MeshStandardMaterial({ color: '#10131c', roughness: 0.42, metalness: 0.15 }),
      rim: new THREE.MeshBasicMaterial({ color: new THREE.Color('#9db2ff').multiplyScalar(0.45), toneMapped: false }),
      doorLight: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a8').multiplyScalar(0.9), toneMapped: false }),
      water: new THREE.MeshStandardMaterial({ color: '#04060c', roughness: 0.12, metalness: 0.9 }),
    }),
    [],
  );
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);

  // Water to near the horizon, with a cut where the passage and the lobby stand
  // (south of the gate), so it never shows through their floors. Through the cut
  // the visitor sees the sky's mirrored lower half, which reads as more water.
  const water = useMemo(() => {
    const r = SKY_RADIUS - 6;
    const shape = new THREE.Shape().absarc(0, 0, r, 0, Math.PI * 2, false);
    const gate = Math.max(...def.polygon.map(([, z]) => z)) + 0.05;
    // Shape space is (x, -z): the group below lays it flat with rotation-x −90°.
    const cut = new THREE.Path().moveTo(-CUT_HALF_WIDTH, -gate).lineTo(-CUT_HALF_WIDTH, -(gate + CUT_DEPTH)).lineTo(CUT_HALF_WIDTH, -(gate + CUT_DEPTH)).lineTo(CUT_HALF_WIDTH, -gate);
    shape.holes.push(cut);
    return new THREE.ShapeGeometry(shape, 96);
  }, [def.polygon]);
  useEffect(() => () => water.dispose(), [water]);

  // A soft warm glow in the air behind each painting: each work floats in its own light.
  const halos = useMemo(
    () =>
      def.paintings.map((spot) => {
        const placed = WORLD.paintings.find((p) => p.roomId === def.id && p.painting.id === spot.paintingId)!;
        const [x, z] = pointOnWall(room.walls[spot.wall], spot.offset, -0.08);
        const size = Math.max(placed.widthM, placed.heightM) * 2.6 + 0.8;
        return { x, z, y: placed.position[1], size, angle: room.walls[spot.wall].facingAngle };
      }),
    [def, room.walls],
  );
  const haloTexture = useMemo(() => glowTexture(), []);
  const haloMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ map: haloTexture, color: new THREE.Color('#ffcf9a').multiplyScalar(0.42), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    [haloTexture],
  );
  useEffect(() => () => (haloTexture.dispose(), haloMaterial.dispose()), [haloTexture, haloMaterial]);
  const benches = def.blocked?.filter((b) => b.kind === 'bench') ?? [];

  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <StarDome radius={SKY_RADIUS} baseY={0} swirlPaintingId={def.swirlPaintingId} rimFade={false} spin={0.004} below />
      <group rotation-x={-Math.PI / 2}>
        {quality === 'high' ? <WaterMirror geometry={water} clarity={0.9} tint="#e4eaff" /> : <mesh geometry={water} material={materials.water} />}
      </group>

      {/* A faint line of light on the water along the rim, broken at the gate. */}
      {room.walls.flatMap((wall) =>
        solidSpans(wall, def.doorways).map(([from, to]) => (
          <WallStrip key={`${wall.index}-${from}`} wall={wall} from={from} to={to} y={0.004} height={0.008} depth={0.025} material={materials.rim} />
        )),
      )}

      {halos.map((h, i) => (
        <mesh key={i} position={[h.x, h.y, h.z]} rotation-y={h.angle} material={haloMaterial} userData={{ bake: 'skip' }}>
          <planeGeometry args={[h.size, h.size]} />
        </mesh>
      ))}

      {def.doorways.map((door, i) => (
        <Gate key={i} wall={room.walls[door.wall]} offset={door.offset} width={door.width} height={door.height} stone={materials.stele} light={materials.doorLight} />
      ))}

      <Fireflies area={def.polygon} count={36} heights={[0.4, 3.2]} />

      {benches.map((b, i) => {
        const box = bounds(b.outline);
        return <Bench key={i} position={[box.cx, 0, box.cz]} width={box.w} depth={box.d} />;
      })}
    </group>
  );
}

/** Radial falloff for the halos: bright core, long soft tail. */
function glowTexture(): THREE.Texture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    g.addColorStop(t, `rgba(255,255,255,${Math.pow(1 - t, 2.4).toFixed(4)})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The one built thing in the night: a slim dark slab standing on the water, a warm line around its opening. */
function Gate({ wall, offset, width, height, stone, light }: { wall: Wall; offset: number; width: number; height: number; stone: THREE.Material; light: THREE.Material }) {
  const l = offset - width / 2;
  const r = offset + width / 2;
  const top = height + GATE.above;
  const t = GATE.thickness;
  const line = 0.03;
  return (
    <group>
      <WallStrip wall={wall} from={l - GATE.side} to={l} y={top / 2} height={top} depth={t} material={stone} />
      <WallStrip wall={wall} from={r} to={r + GATE.side} y={top / 2} height={top} depth={t} material={stone} />
      <WallStrip wall={wall} from={l} to={r} y={(top + height) / 2} height={GATE.above} depth={t} material={stone} />
      {/* Light line framing the opening, on the face toward the room. */}
      <WallStrip wall={wall} from={l - line} to={l} y={height / 2} height={height} depth={t + 0.004} material={light} />
      <WallStrip wall={wall} from={r} to={r + line} y={height / 2} height={height} depth={t + 0.004} material={light} />
      <WallStrip wall={wall} from={l - line} to={r + line} y={height + line / 2} height={line} depth={t + 0.004} material={light} />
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
