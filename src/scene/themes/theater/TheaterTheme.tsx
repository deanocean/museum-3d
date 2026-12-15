import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { AISLE, CORRIDOR, FLATS, FLOOR, HOUSE, STAGE, STAGE_STAIRS } from '../../../content/rooms/theater';
import type { VeilLook } from '../../ThresholdVeil';
import { LightDoor } from '../NightTheme';
import type { ThemeProps } from '../types';

/**
 * Gallery V, the theatre of light — SKELETON. Plain blocks in clay colours,
 * a floating name over each part, and translucent cones where each work's
 * light will fall, so the plan can be checked before anything is modelled.
 * See src/content/rooms/theater.ts for the plan and the numbers.
 */

export const THEATER_VEIL: VeilLook = { base: '#0b0806', mist: '#1c140d', stars: false };

const CLAY = {
  wall: '#3b3631',
  wood: '#7a5f45',
  woodDark: '#4e3c2c',
  floor: '#4a423a',
  stage: '#2e2925',
  flat: '#a49b8f',
  gilt: '#9c8556',
  corridor: '#2a2622',
};
const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
const glow = (color: string) => new THREE.MeshBasicMaterial({ color, toneMapped: false });

const { cx, cz, rOrchestra, rTop, rWall } = HOUSE;
const SX0 = cx - STAGE.halfWidth;
const SX1 = cx + STAGE.halfWidth;
const TIERS = 6;
const TIER_RISE = (FLOOR.top - FLOOR.orchestra) / TIERS;
const TIER_RUN = (rTop - rOrchestra) / TIERS;
const H = 14;

/** Plan outline (x, z) → a solid from y0 to y1. */
function prism(outline: readonly (readonly [number, number])[], y0: number, y1: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

/** Half a horseshoe band (radii r0…r1 round the back, then the straight arm to the proscenium), leaving the aisle open. */
function band(r0: number, r1: number, sign: 1 | -1, gap: number = AISLE.halfWidth): [number, number][] {
  const pts: [number, number][] = [];
  const a1 = Math.asin(Math.min(1, gap / r1));
  const a0 = Math.asin(Math.min(1, gap / r0));
  for (let i = 0; i <= 16; i++) {
    const a = a1 + ((Math.PI / 2 - a1) * i) / 16;
    pts.push([cx + sign * r1 * Math.sin(a), cz + r1 * Math.cos(a)]);
  }
  pts.push([cx + sign * r1, STAGE.front], [cx + sign * r0, STAGE.front]);
  for (let i = 0; i <= 16; i++) {
    const a = Math.PI / 2 - ((Math.PI / 2 - a0) * i) / 16;
    pts.push([cx + sign * r0 * Math.sin(a), cz + r0 * Math.cos(a)]);
  }
  return pts;
}

function Box({ at, size, color, material }: { at: [number, number, number]; size: [number, number, number]; color?: string; material?: THREE.Material }) {
  const m = useMemo(() => material ?? mat(color ?? CLAY.wall), [material, color]);
  return (
    <mesh position={at} material={m}>
      <boxGeometry args={size} />
    </mesh>
  );
}

/** Scripts enlarge the names for the overhead plan (?debug: window.__theater.labelZoom). */
const LABELS = { zoom: 1 };
if (typeof window !== 'undefined' && new URLSearchParams(location.search).has('debug'))
  (window as unknown as { __theater: unknown }).__theater = {
    labelZoom(z: number) {
      LABELS.zoom = z;
    },
  };

/** A floating name, always facing the camera. */
function Label({ at, text, sub, scale = 1 }: { at: [number, number, number]; text: string; sub?: string; scale?: number }) {
  const sprite = useMemo(() => {
    const W = 1024;
    const Hh = sub ? 230 : 150;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = Hh;
    const ctx = canvas.getContext('2d')!;
    ctx.font = `600 64px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "WenQuanYi Zen Hei", sans-serif`;
    const w1 = ctx.measureText(text).width;
    ctx.font = `40px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "WenQuanYi Zen Hei", sans-serif`;
    const w2 = sub ? ctx.measureText(sub).width : 0;
    const bw = Math.min(W, Math.max(w1, w2) + 70);
    const x0 = (W - bw) / 2;
    ctx.fillStyle = 'rgba(20,16,12,0.82)';
    ctx.beginPath();
    ctx.roundRect(x0, 6, bw, Hh - 12, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,200,120,0.9)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe7b8';
    ctx.font = `600 64px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "WenQuanYi Zen Hei", sans-serif`;
    ctx.fillText(text, W / 2, 96);
    if (sub) {
      ctx.fillStyle = '#d9cdb8';
      ctx.font = `40px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "WenQuanYi Zen Hei", sans-serif`;
      ctx.fillText(sub, W / 2, 172);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, toneMapped: false, depthWrite: false }));
    s.scale.set(3.2 * scale, (3.2 * scale * Hh) / W, 1);
    s.renderOrder = 10;
    s.userData.base = s.scale.clone();
    return s;
  }, [text, sub, scale]);
  useFrame(() => sprite.scale.copy(sprite.userData.base).multiplyScalar(LABELS.zoom));
  return <primitive object={sprite} position={at} />;
}

/** Where a work's own light will come from: a translucent cone from the source to the canvas. */
function Beam({ from, to, radius = 1.2, color = '#ffd98a' }: { from: [number, number, number]; to: [number, number, number]; radius?: number; color?: string }) {
  const { geometry, position, quaternion } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const len = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(0.08, radius, len, 24, 1, true);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), b.clone().sub(a).normalize());
    return { geometry: g, position: a.clone().add(b).multiplyScalar(0.5), quaternion: q };
  }, [from, to, radius]);
  const m = useMemo(
    () => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }),
    [color],
  );
  return (
    <group>
      <mesh geometry={geometry} position={position} quaternion={quaternion} material={m} />
      <mesh position={from} material={glow(color)}>
        <sphereGeometry args={[0.12, 12, 8]} />
      </mesh>
    </group>
  );
}

/** A candle on a stand: the only light of its bay. */
function Candle({ at, stand }: { at: [number, number, number]; stand: number }) {
  return (
    <group position={at}>
      <Box at={[0, stand / 2, 0]} size={[0.08, stand, 0.08]} color={CLAY.woodDark} />
      <Box at={[0, stand + 0.1, 0]} size={[0.05, 0.2, 0.05]} color="#e8dcc0" />
      <mesh position={[0, stand + 0.26, 0]} material={glow('#ffcf70')}>
        <sphereGeometry args={[0.05, 10, 8]} />
      </mesh>
      <pointLight position={[0, stand + 0.3, 0]} color="#ffb860" intensity={2.5} distance={4} decay={2} />
    </group>
  );
}

function House() {
  const tiers = useMemo(() => {
    const geos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < TIERS; i++) {
      const r0 = rOrchestra + i * TIER_RUN;
      const top = FLOOR.orchestra + (i + 1) * TIER_RISE;
      for (const s of [1, -1] as const) geos.push(prism(band(r0, rWall, s), FLOOR.orchestra - 0.01, top));
    }
    return geos;
  }, []);
  const wood = useMemo(() => mat(CLAY.wood), []);
  const floor = useMemo(() => mat(CLAY.floor), []);
  // Aisle steps down through the tiers.
  const aisleSteps = useMemo(
    () =>
      Array.from({ length: TIERS }, (_, i) => {
        const z = cz + rTop - (i + 0.5) * TIER_RUN;
        const y = FLOOR.top - (i + 1) * TIER_RISE;
        return { z, y };
      }),
    [],
  );
  return (
    <group>
      {tiers.map((g, i) => (
        <mesh key={i} geometry={g} material={wood} />
      ))}
      {/* Orchestra floor. */}
      <mesh geometry={useMemo(() => prism(band(0.01, rOrchestra + 0.3, 1, 0), FLOOR.orchestra - 0.2, FLOOR.orchestra), [])} material={floor} />
      <mesh geometry={useMemo(() => prism(band(0.01, rOrchestra + 0.3, -1, 0), FLOOR.orchestra - 0.2, FLOOR.orchestra), [])} material={floor} />
      {aisleSteps.map(({ z, y }, i) => (
        <Box key={i} at={[cx, (y + FLOOR.orchestra) / 2 - 0.1, z]} size={[AISLE.halfWidth * 2, y - FLOOR.orchestra + 0.2, TIER_RUN]} color={CLAY.woodDark} />
      ))}
      {/* Top walkway, round the back, with a rail along the top tier. */}
      <mesh geometry={useMemo(() => prism(band(rTop, rWall, 1, 0).slice(0, 17).concat(band(rTop, rWall, 1, 0).slice(19)), FLOOR.top - 0.3, FLOOR.top), [])} material={floor} />
      <mesh geometry={useMemo(() => prism(band(rTop, rWall, -1, 0).slice(0, 17).concat(band(rTop, rWall, -1, 0).slice(19)), FLOOR.top - 0.3, FLOOR.top), [])} material={floor} />
      {/* The house wall, with an arcade of plain piers above the walkway. */}
      {Array.from({ length: 13 }, (_, i) => {
        const a = (i / 12) * Math.PI;
        const x = cx - rWall * Math.cos(a);
        const z = cz + rWall * Math.sin(a);
        return <Box key={i} at={[x, FLOOR.top + 3.5, z]} size={[0.6, 7, 0.6]} color={CLAY.gilt} />;
      })}
      <Label at={[cx, 3.2, cz + rTop + 0.6]} text="頂層走道" sub="出了暗廊就站在這裡，第一眼看見遠處亮著的舞台" />
      <Label at={[cx - 7.5, 2.4, cz - 2]} text="觀眾席" sub="馬蹄形木階座位，全空" />
      <Label at={[cx, 1.4, cz + 7.2]} text="中央走道階梯" sub="往下走到樂池" scale={0.8} />
      <Label at={[cx, 0.6, cz - 4]} text="樂池地面（−1.2 m）" scale={0.8} />
    </group>
  );
}

function Chandeliers() {
  const flame = useMemo(() => glow('#ffcf70'), []);
  const ring = useMemo(() => mat(CLAY.gilt), []);
  return (
    <group>
      {[cz + 1, cz - 4, cz - 9].map((z, i) => (
        <group key={i} position={[cx, 7.5, z]}>
          <Box at={[0, 2.5, 0]} size={[0.04, 5, 0.04]} color="#222" />
          <mesh rotation-x={Math.PI / 2} material={ring}>
            <torusGeometry args={[0.9, 0.05, 6, 24]} />
          </mesh>
          {Array.from({ length: 12 }, (_, k) => (
            <mesh key={k} position={[0.9 * Math.cos((k / 12) * Math.PI * 2), 0.12, 0.9 * Math.sin((k / 12) * Math.PI * 2)]} material={flame}>
              <sphereGeometry args={[0.05, 8, 6]} />
            </mesh>
          ))}
        </group>
      ))}
      <Label at={[cx + 2.6, 8.2, cz - 4]} text="燭台吊燈 ×3" sub="觀眾席唯一的光，很暗" scale={0.8} />
    </group>
  );
}

function Stage() {
  const flame = useMemo(() => glow('#ffcf70'), []);
  const opening = STAGE.opening;
  const openH = 9;
  return (
    <group>
      {/* Stage floor, its front face rising out of the orchestra. */}
      <Box at={[cx, (FLOOR.orchestra + FLOOR.stage) / 2, (STAGE.front + STAGE.back) / 2]} size={[STAGE.halfWidth * 2, FLOOR.stage - FLOOR.orchestra, STAGE.front - STAGE.back]} color={CLAY.stage} />
      {/* Steps up onto the stage. */}
      {Array.from({ length: 3 }, (_, i) => {
        const run = (STAGE_STAIRS.z0 - STAGE_STAIRS.z1) / 3;
        const top = FLOOR.orchestra + ((i + 1) * (FLOOR.stage - FLOOR.orchestra)) / 3;
        return <Box key={i} at={[cx, (top + FLOOR.orchestra) / 2, STAGE_STAIRS.z0 - (i + 0.5) * run]} size={[STAGE_STAIRS.halfWidth * 2, top - FLOOR.orchestra, run]} color={CLAY.woodDark} />;
      })}
      {/* Proscenium: piers either side of the opening and the lintel over it, gilt. */}
      <Box at={[cx - (opening + rWall) / 2, (FLOOR.orchestra + H) / 2, STAGE.front - 0.3]} size={[rWall - opening, H - FLOOR.orchestra, 0.6]} color={CLAY.gilt} />
      <Box at={[cx + (opening + rWall) / 2, (FLOOR.orchestra + H) / 2, STAGE.front - 0.3]} size={[rWall - opening, H - FLOOR.orchestra, 0.6]} color={CLAY.gilt} />
      <Box at={[cx, (openH + H) / 2, STAGE.front - 0.3]} size={[opening * 2, H - openH, 0.6]} color={CLAY.gilt} />
      {/* Footlights along the front edge. */}
      {Array.from({ length: 17 }, (_, i) => (
        <mesh key={i} position={[cx - opening + 0.5 + (i * (opening * 2 - 1)) / 16, FLOOR.stage + 0.08, STAGE.front - 0.25]} material={flame}>
          <sphereGeometry args={[0.06, 8, 6]} />
        </mesh>
      ))}
      {/* Stage walls (side and back). */}
      <Box at={[SX0 - 0.15, H / 2, (STAGE.front + STAGE.back) / 2]} size={[0.3, H, STAGE.front - STAGE.back]} color={CLAY.wall} />
      <Box at={[SX1 + 0.15, H / 2, (STAGE.front + STAGE.back) / 2]} size={[0.3, H, STAGE.front - STAGE.back]} color={CLAY.wall} />
      <Box at={[cx, H / 2, STAGE.back - 0.15]} size={[STAGE.halfWidth * 2, H, 0.3]} color={CLAY.wall} />
      {/* Wing flats. */}
      {FLATS.z.map((z) =>
        ([-1, 1] as const).map((s) => (
          <Box key={`${z}${s}`} at={[cx + s * (STAGE.halfWidth + FLATS.inner) / 2, 3.25, z]} size={[STAGE.halfWidth - FLATS.inner, 6.5, 0.14]} color={CLAY.flat} />
        )),
      )}
      <Label at={[cx, openH + 1.2, STAGE.front + 0.4]} text="舞台口" sub="寬 12 m、高 9 m，金色框" />
      <Label at={[cx + 3, 0.9, STAGE.front + 0.6]} text="腳燈" sub="舞台前緣一排燭火" scale={0.75} />
      <Label at={[cx - 1.8, 0.2, STAGE_STAIRS.z0 + 0.6]} text="上舞台階梯" scale={0.7} />
      <Label at={[cx - 6.5, 7.4, FLATS.z[0]]} text="景片" sub="側翼佈景板，把舞台隔成四個畫龕" scale={0.85} />
    </group>
  );
}

/** Each work's own light, and its name. */
function WorkLights() {
  const wx = SX0;
  const ex = SX1;
  return (
    <group>
      {/* L1 Caravaggio: a hard beam from high on the viewer's right, as in the painting. */}
      <Beam from={[wx + 3.5, 8, -37.6]} to={[wx, 2.6, -33]} radius={1.3} />
      <Label at={[wx + 2.6, 4.6, -33.5]} text="L1 卡拉瓦喬《聖馬太蒙召》" sub="光：右上方一道斜射硬光" scale={0.95} />
      {/* R1 Artemisia: one candle, left of the canvas. */}
      <Candle at={[ex - 0.9, 0, -34.8]} stand={1.05} />
      <Label at={[ex - 2.6, 3.4, -33.5]} text="R1 阿特蜜希雅《茱蒂絲與女僕》" sub="光：畫左側一支蠟燭" scale={0.95} />
      {/* L2 La Tour: a candle low on a table in front. */}
      <Box at={[wx + 0.8, 0.35, -37.9]} size={[0.6, 0.7, 0.5]} color={CLAY.woodDark} />
      <Candle at={[wx + 0.8, 0.7, -37.9]} stand={0.02} />
      <Label at={[wx + 2.6, 3.2, -38.5]} text="L2 德・拉圖爾《懺悔的抹大拉》" sub="光：桌上一支燭火，其餘全黑" scale={0.95} />
      {/* R2 Velázquez: broad window light from the viewer's right. */}
      <Beam from={[ex - 2.5, 7, -36.6]} to={[ex, 2.1, -38.5]} radius={1.9} color="#fff0d0" />
      <Label at={[ex - 2.6, 4.8, -38.5]} text="R2 維拉斯奎茲《宮娥》" sub="光：右側寬柔的窗光" scale={0.95} />
      {/* Night Watch: a stage spot from high on the left. */}
      <Beam from={[cx - 4.5, 10, -40.5]} to={[cx, 2.5, -47]} radius={2.6} />
      <Label at={[cx, 5.4, -46.2]} text="林布蘭《夜巡》" sub="舞台背景位置，原尺寸 4.5×3.8 m；左上方舞台聚光" />
    </group>
  );
}

function Corridor() {
  const { halfWidth: hw, rampFrom, rampTo } = CORRIDOR;
  const len = 7;
  const z1 = -len;
  const ramp = useMemo(() => {
    const g = new THREE.PlaneGeometry(hw * 2, Math.hypot(rampFrom - rampTo, FLOOR.top));
    g.rotateX(-Math.PI / 2 + Math.atan2(FLOOR.top, rampFrom - rampTo));
    g.translate(0, FLOOR.top / 2, (rampFrom + rampTo) / 2);
    return g;
  }, [hw, rampFrom, rampTo]);
  return (
    <group>
      <mesh geometry={ramp} material={useMemo(() => mat(CLAY.corridor), [])} />
      <Box at={[0, -0.05, (0 + rampFrom) / 2]} size={[hw * 2, 0.1, -rampFrom]} color={CLAY.corridor} />
      <Box at={[0, FLOOR.top - 0.05, (rampTo + z1) / 2]} size={[hw * 2, 0.1, rampTo - z1]} color={CLAY.corridor} />
      <Box at={[-hw - 0.1, 2.2, z1 / 2]} size={[0.2, 4.4, len]} color={CLAY.corridor} />
      <Box at={[hw + 0.1, 2.2, z1 / 2]} size={[0.2, 4.4, len]} color={CLAY.corridor} />
      <Box at={[0, 4.5, z1 / 2]} size={[hw * 2 + 0.4, 0.2, len]} color={CLAY.corridor} />
      {/* The door at the top, ajar: a blade of light through the gap. */}
      <mesh position={[0.15, FLOOR.top + 1.4, z1 + 0.05]} material={useMemo(() => glow('#ffd58a'), [])}>
        <planeGeometry args={[0.16, 2.8]} />
      </mesh>
      <Label at={[0, 3.2, -3]} text="入口暗廊" sub="全黑、往上爬的暗梯，盡頭門縫透出一道光" />
    </group>
  );
}

export function TheaterTheme({ room }: ThemeProps) {
  const { placement, def } = room;
  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <hemisphereLight args={['#fff1dc', '#3a3026', 0.9]} />
      <Corridor />
      <House />
      <Chandeliers />
      <Stage />
      <WorkLights />
      {def.doorways.map((door, i) => (
        <LightDoor key={i} roomId={def.id} wall={room.walls[door.wall]} offset={door.offset} width={door.width} height={door.height} look={THEATER_VEIL} lineColor="#ffd9a0" />
      ))}
    </group>
  );
}
