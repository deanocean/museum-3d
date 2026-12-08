import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getRoom } from '../../content/rooms';
import type { Entrance, FutureDoor, Localized, Vec2 } from '../../content/types';
import { bounds, circle, pointOnWall, type Wall } from '../../lib/geometry';
import { marble, plaster, woodPlanks, textTexture } from '../../lib/proceduralTextures';
import { scannedMaterial } from '../../lib/scannedMaterial';
import { outlineGeometry } from '../../lib/uvPlane';
import { WORLD } from '../../world/world';
import { RoomShell, WallStrip } from '../RoomShell';
import { solidSpans } from '../../world/world';
import { Fireflies } from './Fireflies';
import type { ThemeProps } from './types';

const SKYLIGHT_RADIUS = 2.6;
/** Dust motes drift in the sun shaft under the skylight. */
const DUST_AREA = circle(0.4, 0.6, 1.6, 12);
const DUST_HEIGHTS: [number, number] = [0.4, 6];
const WELL_HEIGHT = 1.4;
const SERIF = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';

/**
 * The rotunda: warm limestone and plaster, polished marble, pilasters at every
 * corner, ribs running to a round skylight, and daylight falling through it
 * onto a lectern that shows the museum plan.
 */
export function LobbyTheme({ room }: ThemeProps) {
  const { def } = room;
  const H = def.wallHeight;

  const mats = useMemo(() => {
    const wall = plaster('#ece6da', 3, 0.05);
    const floor = marble('#eeeae2', '#c3bdb1', 11);
    return {
      // Scanned plaster surface (relief, roughness, occlusion) under the warm white paint.
      wall: scannedMaterial('white_plaster_02', { uvTile: 3, color: '#ece6da', useColorMap: false, normalScale: 0.4, aoIntensity: 0.25 }, { map: wall.map, roughnessMap: wall.roughness }),
      limestone: new THREE.MeshStandardMaterial({
        color: '#d9cfbc',
        roughness: 0.7,
      }),
      darkStone: new THREE.MeshStandardMaterial({
        color: '#5a5045',
        roughness: 0.35,
      }),
      ceiling: new THREE.MeshStandardMaterial({
        map: wall.map,
        roughness: 1,
        side: THREE.BackSide,
      }),
      // Honed limestone flags, scanned; a little sheen so the skylight reads on them.
      floor: Object.assign(
        scannedMaterial('marble_01', { uvTile: 2.4, roughness: 0.55, sizeScale: 1.4 }, { map: floor.map, roughnessMap: floor.roughness }),
        { userData: { envScale: 1.2 } },
      ),
    };
  }, []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  const floor = useMemo(() => outlineGeometry(def.polygon, 2.4), [def.polygon]);
  const ceiling = useMemo(() => {
    const hole = new THREE.Path();
    hole.absarc(0, 0, SKYLIGHT_RADIUS, 0, Math.PI * 2, true);
    return outlineGeometry(def.polygon, 3, [hole]);
  }, [def.polygon]);
  useEffect(() => () => (floor.dispose(), ceiling.dispose()), [floor, ceiling]);
  const pedestal = def.blocked?.find((b) => b.kind === 'pedestal');

  return (
    <RoomShell
      room={room}
      wallMaterial={mats.wall}
      wallTile={3}
      skirting={{ material: mats.darkStone, height: 0.2, depth: 0.03, profile: 'plinth' }}
      architrave={{ material: mats.limestone, width: 0.22 }}
    >
      <mesh geometry={floor} material={mats.floor} receiveShadow />

      {/* Ceiling, ribs and the skylight well */}
      <mesh geometry={ceiling} position-y={H} material={mats.ceiling} receiveShadow />
      {room.walls.map((w) => (
        <Rib key={w.index} from={w.start} height={H} material={mats.limestone} />
      ))}
      <mesh position-y={H + WELL_HEIGHT / 2} material={mats.ceiling}>
        <cylinderGeometry args={[SKYLIGHT_RADIUS, SKYLIGHT_RADIUS, WELL_HEIGHT, 64, 1, true]} />
      </mesh>
      <mesh position-y={H} rotation-x={Math.PI / 2} material={mats.limestone}>
        <torusGeometry args={[SKYLIGHT_RADIUS, 0.09, 10, 64]} />
      </mesh>
      <SkyDisc y={H + WELL_HEIGHT} />
      <SkylightMuntins y={H + WELL_HEIGHT - 0.06} />
      <LightShaft height={H + WELL_HEIGHT} />
      <Fireflies area={DUST_AREA} count={40} color="#fff1d6" heights={DUST_HEIGHTS} size={5} brightness={0.35} pulse={false} />

      {/* Limestone dado, entablature and cornice */}
      {room.walls.map((wall) => (
        <group key={wall.index}>
          {/* Dado and rail stop at open doorways (the rail used to run straight across the night hall's door). */}
          {solidSpans(wall, def.doorways).map(([from, to]) => (
            <group key={from}>
              <WallStrip wall={wall} from={from} to={to} y={0.5} height={1.0} depth={0.012} material={mats.limestone} />
              <WallStrip wall={wall} from={from} to={to} y={1.02} height={0.07} depth={0.045} material={mats.limestone} profile="chairRail" />
            </group>
          ))}
          <WallStrip wall={wall} from={-wall.length / 2} to={wall.length / 2} y={H - 0.9} height={0.14} depth={0.06} material={mats.limestone} profile="band" />
          <WallStrip wall={wall} from={-wall.length / 2} to={wall.length / 2} y={H - 0.5} height={0.5} depth={0.03} material={mats.limestone} />
          <WallStrip wall={wall} from={-wall.length / 2} to={wall.length / 2} y={H - 0.17} height={0.34} depth={0.24} material={mats.limestone} profile="cornice" />
        </group>
      ))}

      {room.walls.map((wall) => (
        <Pilaster key={`p${wall.index}`} at={wall.start} height={H} material={mats.limestone} />
      ))}

      {def.doorways.map((door, i) => {
        const to = room.doorLinks[i];
        if (!to) return null;
        const target = getRoom(to);
        return (
          <Sign key={i} wall={room.walls[door.wall]} offset={door.offset} y={door.height + 0.62} title={target.name} subtitle={target.subtitle} />
        );
      })}
      {(def.futureDoors ?? []).map((fd, i) => (
        <FutureDoorway key={i} wall={room.walls[fd.wall]} door={fd} stone={mats.limestone} />
      ))}
      {def.entrance && <EntranceDoors wall={room.walls[def.entrance.wall]} entrance={def.entrance} stone={mats.limestone} />}
      {pedestal && <PlanLectern outline={pedestal.outline} />}

      <Sun height={H + WELL_HEIGHT - 0.2} />
    </RoomShell>
  );
}

/** Late-morning sun through the oculus: a warm, soft-edged patch on the floor. */
function Sun({ height }: { height: number }) {
  const light = useRef<THREE.SpotLight>(null);
  const target = useRef<THREE.Object3D>(null);
  useLayoutEffect(() => {
    if (light.current && target.current) light.current.target = target.current;
  }, []);
  return (
    <>
      <object3D ref={target} position={[0.9, 0, 1.6]} />
      <spotLight
        ref={light}
        position={[-0.5, height, -0.9]}
        color="#fff0d8"
        intensity={480}
        angle={0.27}
        penumbra={0.35}
        decay={2}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0003}
      />
    </>
  );
}

/** Blue sky with soft cloud, seen up the light well (not a blown-out white disc). */
function SkyDisc({ y }: { y: number }) {
  const tex = useMemo(
    () =>
      canvasTexture(512, 512, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w * 0.4, h * 0.4, 0, w / 2, h / 2, w * 0.7);
        g.addColorStop(0, '#dce9fb');
        g.addColorStop(1, '#8fb3e6');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 26; i++) {
          const x = Math.random() * w;
          const yy = Math.random() * h;
          const r = 40 + Math.random() * 90;
          const c = ctx.createRadialGradient(x, yy, 0, x, yy, r);
          c.addColorStop(0, 'rgba(255,255,255,0.55)');
          c.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = c;
          ctx.fillRect(x - r, yy - r, r * 2, r * 2);
        }
      }),
    [],
  );
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh position-y={y} rotation-x={Math.PI / 2}>
      <circleGeometry args={[SKYLIGHT_RADIUS, 64]} />
      <meshBasicMaterial map={tex} color={new THREE.Color(1.5, 1.5, 1.5)} toneMapped={false} />
    </mesh>
  );
}

/** A stone rib on the ceiling from a corner to the skylight ring. */
function Rib({ from, height, material }: { from: Vec2; height: number; material: THREE.Material }) {
  const r = Math.hypot(from[0], from[1]);
  const len = r - SKYLIGHT_RADIUS;
  const mid = (SKYLIGHT_RADIUS + r) / 2;
  const angle = Math.atan2(from[0], from[1]);
  return (
    <mesh position={[Math.sin(angle) * mid, height - 0.09, Math.cos(angle) * mid]} rotation-y={angle} material={material}>
      <boxGeometry args={[0.28, 0.18, len]} />
    </mesh>
  );
}

/** Faint cone of light from the skylight to the floor. */
function LightShaft({ height }: { height: number }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color('#fff1d6') } },
        vertexShader: /* glsl */ `
          varying float vY; varying vec3 vN; varying vec3 vView;
          void main() {
            vY = uv.y;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vView = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; varying float vY; varying vec3 vN; varying vec3 vView;
          void main() {
            float edge = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vView))), 0.0, 1.0), 1.5);
            float a = (1.0 - edge) * smoothstep(0.0, 0.7, vY) * 0.05;
            gl_FragColor = vec4(uColor * a, 1.0);
          }`,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  // Leans the same way as the sun: from (−0.5, −0.9) at the top to (0.9, 1.6) on the floor.
  const lean = Math.atan2(Math.hypot(1.4, 2.5), height);
  const dir = Math.atan2(1.4, 2.5);
  return (
    <group position={[0.2, height / 2, 0.35]} rotation-y={dir}>
      <mesh rotation-x={-lean} material={material}>
        <cylinderGeometry args={[SKYLIGHT_RADIUS * 0.9, 2.1, height / Math.cos(lean), 48, 1, true]} />
      </mesh>
    </group>
  );
}

function SkylightMuntins({ y }: { y: number }) {
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#3a3833',
        metalness: 0.6,
        roughness: 0.4,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <group position-y={y}>
      {[0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4].map((a) => (
        <mesh key={a} rotation-y={a} material={mat}>
          <boxGeometry args={[SKYLIGHT_RADIUS * 2, 0.08, 0.06]} />
        </mesh>
      ))}
      <mesh rotation-x={Math.PI / 2} material={mat}>
        <torusGeometry args={[SKYLIGHT_RADIUS * 0.55, 0.035, 8, 64]} />
      </mesh>
    </group>
  );
}

/** Half-round pilaster with base and capital, set into a corner. */
function Pilaster({ at, height, material }: { at: Vec2; height: number; material: THREE.Material }) {
  return (
    <group position={[at[0], 0, at[1]]}>
      <mesh position-y={height / 2} material={material} castShadow receiveShadow>
        <cylinderGeometry args={[0.3, 0.3, height - 0.9, 32]} />
      </mesh>
      <mesh position-y={0.25} material={material} castShadow receiveShadow>
        <cylinderGeometry args={[0.4, 0.42, 0.5, 32]} />
      </mesh>
      <mesh position-y={height - 0.6} material={material} castShadow>
        <cylinderGeometry args={[0.42, 0.32, 0.4, 32]} />
      </mesh>
    </group>
  );
}

const canvasTexture = textTexture;

/** Bronze sign with gilt lettering above a doorway. */
const COMING_SOON: Localized = { zh: '籌備中', en: 'Coming soon' };

function Sign({
  wall,
  offset,
  y,
  title,
  subtitle,
  muted = false,
}: {
  wall: Wall;
  offset: number;
  y: number;
  title: Localized;
  subtitle?: Localized;
  muted?: boolean;
}) {
  const tex = useMemo(
    () =>
      canvasTexture(1600, 440, (ctx, w, h) => {
        ctx.fillStyle = '#2a251f';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#b8955a';
        ctx.lineWidth = 6;
        ctx.strokeRect(18, 18, w - 36, h - 36);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e3c88f';
        ctx.font = `600 ${subtitle ? 120 : 132}px ${SERIF}`;
        ctx.fillText(title.zh, w / 2, subtitle ? 190 : 265);
        if (subtitle) {
          ctx.font = `${muted ? 400 : 600} ${muted ? 80 : 92}px ${SERIF}`;
          ctx.fillStyle = muted ? '#a39a8a' : '#d4bf94';
          ctx.fillText(subtitle.zh, w / 2, 340);
        }
      }),
    [title, subtitle, muted],
  );
  useEffect(() => () => tex.dispose(), [tex]);
  const [x, z] = pointOnWall(wall, offset, 0.03);
  return (
    <mesh position={[x, y, z]} rotation-y={wall.facingAngle}>
      <planeGeometry args={[2.6, 0.715]} />
      <meshStandardMaterial map={tex} roughness={0.5} metalness={0.2} />
    </mesh>
  );
}

function useDoorMaterials() {
  const mats = useMemo(() => {
    const t = woodPlanks('#4a3324', 41, 2);
    return {
      wood: scannedMaterial('european_walnut_veneer_04', { uvTile: 1, color: '#8a6a52', roughness: 0.8 }, { map: t.map, roughnessMap: t.roughness }),
      // Raised panels in the same walnut, a shade deeper and with a waxed sheen.
      panel: scannedMaterial('european_walnut_veneer_04', { uvTile: 1, color: '#74563f', roughness: 0.6 }, { map: t.map, color: '#d8c8b8', roughness: 0.55 }),
      brass: new THREE.MeshStandardMaterial({
        color: '#b08d4f',
        metalness: 1,
        roughness: 0.3,
      }),
    };
  }, []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  return mats;
}

/** One door leaf with two raised panels, laid on the wall between offsets. */
function DoorLeaf({
  wall,
  from,
  to,
  height,
  mats,
}: {
  wall: Wall;
  from: number;
  to: number;
  height: number;
  mats: ReturnType<typeof useDoorMaterials>;
}) {
  const inset = 0.14;
  const lowerTop = height * 0.38;
  return (
    <>
      <WallStrip wall={wall} from={from} to={to} y={height / 2} height={height} depth={0.03} material={mats.wood} />
      <WallStrip
        wall={wall}
        from={from + inset}
        to={to - inset}
        y={(inset + lowerTop) / 2}
        height={lowerTop - inset}
        depth={0.045}
        material={mats.panel}
      />
      <WallStrip
        wall={wall}
        from={from + inset}
        to={to - inset}
        y={(lowerTop + inset + height - inset) / 2}
        height={height - inset - lowerTop - inset}
        depth={0.045}
        material={mats.panel}
      />
    </>
  );
}

/** Closed oak double doors behind a rope, with a sign naming the gallery to come. */
function FutureDoorway({ wall, door, stone }: { wall: Wall; door: FutureDoor; stone: THREE.Material }) {
  const mats = useDoorMaterials();
  const W = door.width ?? 2.6;
  const Hd = door.height ?? 3.8;
  const o = door.offset;
  return (
    <group>
      <WallStrip wall={wall} from={o - W / 2 - 0.22} to={o - W / 2} y={Hd / 2} height={Hd} depth={0.06} material={stone} />
      <WallStrip wall={wall} from={o + W / 2} to={o + W / 2 + 0.22} y={Hd / 2} height={Hd} depth={0.06} material={stone} />
      <WallStrip wall={wall} from={o - W / 2 - 0.22} to={o + W / 2 + 0.22} y={Hd + 0.11} height={0.22} depth={0.07} material={stone} />
      <DoorLeaf wall={wall} from={o - W / 2} to={o - 0.008} height={Hd} mats={mats} />
      <DoorLeaf wall={wall} from={o + 0.008} to={o + W / 2} height={Hd} mats={mats} />
      {[-0.1, 0.1].map((dx) => (
        <WallStrip key={dx} wall={wall} from={o + dx - 0.015} to={o + dx + 0.015} y={1.1} height={0.45} depth={0.08} material={mats.brass} />
      ))}
      <Stanchions wall={wall} offset={o} width={W + 0.6} brass={mats.brass} />
      <Sign wall={wall} offset={o} y={Hd + 0.62} title={door.label} subtitle={COMING_SOON} muted />
    </group>
  );
}

/** Two brass posts and a red rope across a closed doorway. */
function Stanchions({ wall, offset, width, brass }: { wall: Wall; offset: number; width: number; brass: THREE.Material }) {
  const rope = useMemo(() => new THREE.MeshStandardMaterial({ color: '#7a1f24', roughness: 0.8 }), []);
  const [ax, az] = pointOnWall(wall, offset - width / 2, 0.55);
  const [bx, bz] = pointOnWall(wall, offset + width / 2, 0.55);
  const curve = useMemo(
    () =>
      new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(ax, 0.92, az),
        new THREE.Vector3((ax + bx) / 2, 0.62, (az + bz) / 2),
        new THREE.Vector3(bx, 0.92, bz),
      ),
    [ax, az, bx, bz],
  );
  useEffect(() => () => rope.dispose(), [rope]);
  return (
    <group>
      {[
        [ax, az],
        [bx, bz],
      ].map(([x, z]) => (
        <group key={x} position={[x, 0, z]}>
          <mesh position-y={0.47} material={brass} castShadow>
            <cylinderGeometry args={[0.025, 0.025, 0.94, 16]} />
          </mesh>
          <mesh position-y={0.02} material={brass}>
            <cylinderGeometry args={[0.16, 0.18, 0.04, 24]} />
          </mesh>
          <mesh position-y={0.96} material={brass}>
            <sphereGeometry args={[0.04, 16, 12]} />
          </mesh>
        </group>
      ))}
      <mesh material={rope}>
        <tubeGeometry args={[curve, 32, 0.022, 8, false]} />
      </mesh>
    </group>
  );
}

/** The museum's front doors: tall, closed, daylight through the transom. */
function EntranceDoors({ wall, entrance, stone }: { wall: Wall; entrance: Entrance; stone: THREE.Material }) {
  const mats = useDoorMaterials();
  const glow = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#fff4e0').multiplyScalar(1.4),
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => glow.dispose(), [glow]);
  const { offset: o, width: W, height: Hd } = entrance;
  const [tx, tz] = pointOnWall(wall, o, 0.012);
  return (
    <group>
      <WallStrip wall={wall} from={o - W / 2 - 0.3} to={o - W / 2} y={(Hd + 1.2) / 2} height={Hd + 1.2} depth={0.08} material={stone} />
      <WallStrip wall={wall} from={o + W / 2} to={o + W / 2 + 0.3} y={(Hd + 1.2) / 2} height={Hd + 1.2} depth={0.08} material={stone} />
      <WallStrip wall={wall} from={o - W / 2 - 0.3} to={o + W / 2 + 0.3} y={Hd + 1.35} height={0.3} depth={0.09} material={stone} />
      <DoorLeaf wall={wall} from={o - W / 2} to={o - 0.01} height={Hd} mats={mats} />
      <DoorLeaf wall={wall} from={o + 0.01} to={o + W / 2} height={Hd} mats={mats} />
      <WallStrip wall={wall} from={o - W / 2} to={o + W / 2} y={Hd + 0.08} height={0.12} depth={0.05} material={stone} />
      <mesh position={[tx, Hd + 0.65, tz]} rotation-y={wall.facingAngle} material={glow}>
        <planeGeometry args={[W, 0.9]} />
      </mesh>
    </group>
  );
}

/** A pale stone lectern, its top sloped 15° toward the entrance, with the plan inlaid in brass. */
function PlanLectern({ outline }: { outline: readonly Vec2[] }) {
  const { cx, cz } = bounds(outline);
  const tex = useMemo(() => planTexture(), []);
  const mats = useMemo(
    () => ({
      stone: new THREE.MeshStandardMaterial({
        color: '#e4dccd',
        roughness: 0.55,
      }),
      top: new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.35,
        metalness: 0.25,
      }),
    }),
    [tex],
  );
  useEffect(() => () => (tex.dispose(), mats.stone.dispose(), mats.top.dispose()), [tex, mats]);
  const tilt = THREE.MathUtils.degToRad(15);
  return (
    <group position={[cx, 0, cz]}>
      <mesh position-y={0.45} material={mats.stone} castShadow receiveShadow>
        <boxGeometry args={[0.7, 0.9, 0.5]} />
      </mesh>
      <mesh position-y={0.03} material={mats.stone} receiveShadow>
        <boxGeometry args={[0.9, 0.06, 0.7]} />
      </mesh>
      {/* Sloped top, facing south so a visitor coming in reads it upright. */}
      <group position-y={0.98} rotation-x={tilt}>
        <mesh material={mats.stone} castShadow receiveShadow>
          <boxGeometry args={[1.15, 0.08, 0.85]} />
        </mesh>
        <mesh position-y={0.041} rotation-x={-Math.PI / 2} material={mats.top}>
          <planeGeometry args={[1.0, 0.72]} />
        </mesh>
      </group>
    </group>
  );
}

/** Draws the floor plan from WORLD, so the plan stays right as rooms are added. */
function planTexture(): THREE.CanvasTexture {
  return canvasTexture(1400, 1008, (ctx, w, h) => {
    ctx.fillStyle = '#2b2722';
    ctx.fillRect(0, 0, w, h);
    const pts = WORLD.rooms.flatMap((r) => r.worldPolygon);
    const minX = Math.min(...pts.map((p) => p[0]));
    const maxX = Math.max(...pts.map((p) => p[0]));
    const minZ = Math.min(...pts.map((p) => p[1]));
    const maxZ = Math.max(...pts.map((p) => p[1]));
    const scale = Math.min((w * 0.8) / (maxX - minX), (h * 0.72) / (maxZ - minZ));
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const P = (x: number, z: number) => [w / 2 + (x - cx) * scale, h * 0.55 + (z - cz) * scale] as const;

    ctx.strokeStyle = '#c9a76a';
    ctx.lineWidth = 5;
    for (const r of WORLD.rooms) {
      ctx.beginPath();
      r.worldPolygon.forEach(([x, z], i) => (i ? ctx.lineTo(...P(x, z)) : ctx.moveTo(...P(x, z))));
      ctx.closePath();
      ctx.fillStyle = 'rgba(201,167,106,0.10)';
      ctx.fill();
      ctx.stroke();
    }
    for (const p of WORLD.passages) {
      ctx.strokeStyle = '#2b2722';
      ctx.lineWidth = p.width * scale - 6;
      ctx.beginPath();
      ctx.moveTo(...P(p.a[0], p.a[1]));
      ctx.lineTo(...P(p.b[0], p.b[1]));
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    for (const r of WORLD.rooms) {
      const c = r.worldPolygon.reduce((a, p) => [a[0] + p[0] / r.worldPolygon.length, a[1] + p[1] / r.worldPolygon.length], [0, 0]);
      const [x, y] = P(c[0], c[1]);
      ctx.fillStyle = '#ead7ae';
      ctx.font = `600 46px ${SERIF}`;
      ctx.fillText(r.def.name.zh.replace(/^.*　/, ''), x, y - 6);
      ctx.fillStyle = '#b9a47c';
      ctx.font = `34px ${SERIF}`;
      ctx.fillText(r.def.subtitle.zh, x, y + 40);
    }
    // You are here: the visitor stands south of the lectern.
    const [hx, hy] = P(0, 1.4);
    ctx.fillStyle = '#e8c547';
    ctx.beginPath();
    ctx.arc(hx, hy, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `30px ${SERIF}`;
    ctx.fillText('您在此處', hx, hy + 50);
    ctx.fillStyle = '#ead7ae';
    ctx.font = `600 52px ${SERIF}`;
    ctx.fillText('館內平面圖', w / 2, 80);
    ctx.strokeStyle = '#8a7350';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, w - 28, h - 28);
  });
}
