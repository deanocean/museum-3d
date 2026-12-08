import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getRoom } from '../../content/rooms';
import type { FutureDoor, Localized, Vec2 } from '../../content/types';
import { bounds, circle, pointOnWall, type Wall } from '../../lib/geometry';
import { marble, plaster, textTexture } from '../../lib/proceduralTextures';
import { scannedMaterial } from '../../lib/scannedMaterial';
import { outlineGeometry } from '../../lib/uvPlane';
import { WORLD } from '../../world/world';
import { RoomShell, WallStrip } from '../RoomShell';
import { solidSpans } from '../../world/world';
import { Fireflies } from './Fireflies';
import { SITE } from '../../content/site';
import { BAND, Doorway } from '../lobby/Doorway';
import { Column, useColumnGeometry } from '../lobby/Column';
import { FloorMedallion } from '../lobby/FloorMedallion';
import { Niche, NICHE_WIDTH } from '../lobby/Niche';
import { CofferedDome, oculusHeight, type DomeSpec } from '../lobby/CofferedDome';
import type { ThemeProps } from './types';

const SKYLIGHT_RADIUS = 2.6;
/** The coffered dome springs from just inside the cornice. */
const DOME: DomeSpec = { radius: 7.3, rise: 4.4, oculus: SKYLIGHT_RADIUS, columns: 16 };
/** Dust motes drift in the sun shaft under the skylight. */
const DUST_AREA = circle(0.4, 0.6, 1.6, 12);
const DUST_HEIGHTS: [number, number] = [0.4, 9];
const WELL_HEIGHT = 0.9;
/** The one wall with no doorway (south-west) holds a niche with a bust. */
const NICHE_WALL = 5;
/** Daylight transom over the front doors. */
const ENTRANCE_TRANSOM = 0.7;
const SERIF = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';

/**
 * The rotunda: warm limestone and plaster, polished marble, pilasters at every
 * corner, ribs running to a round skylight, and daylight falling through it
 * onto a lectern that shows the museum plan.
 */
export function LobbyTheme({ room }: ThemeProps) {
  const { def } = room;
  const H = def.wallHeight;
  const oculusY = H + oculusHeight(DOME);
  const column = useColumnGeometry(H);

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
    hole.absarc(0, 0, DOME.radius + 0.05, 0, Math.PI * 2, true);
    return outlineGeometry(def.polygon, 3, [hole]);
  }, [def.polygon]);
  useEffect(() => () => (floor.dispose(), ceiling.dispose()), [floor, ceiling]);
  const pedestal = def.blocked?.find((b) => b.kind === 'pedestal');
  // Every opening with its stone surround, so the dado and rail stop short of the stone.
  const surrounds = useMemo(
    () =>
      [
        ...def.doorways,
        ...(def.futureDoors ?? []).map((fd) => ({ wall: fd.wall, offset: fd.offset, width: fd.width ?? 2.6, height: fd.height ?? 3.8 })),
        ...(def.entrance ? [{ ...def.entrance }] : []),
      ]
        .map((d) => ({ ...d, width: d.width + 2 * BAND + 0.04 }))
        .concat([{ wall: NICHE_WALL, offset: 0, width: NICHE_WIDTH + 0.04, height: 3 }]),
    [def],
  );

  return (
    <RoomShell
      room={room}
      wallMaterial={mats.wall}
      wallTile={3}
      skirting={{ material: mats.darkStone, height: 0.2, depth: 0.03, profile: 'plinth' }}
    >
      <mesh geometry={floor} material={mats.floor} receiveShadow />
      <FloorMedallion radius={3.4} />
      <Niche wall={room.walls[NICHE_WALL]} offset={0} stone={mats.limestone} />

      {/* Flat spandrels from the octagon to the dome, the coffered dome, and the oculus well */}
      <mesh geometry={ceiling} position-y={H} material={mats.ceiling} receiveShadow />
      <CofferedDome spec={DOME} y={H} />
      <mesh position-y={oculusY + WELL_HEIGHT / 2} material={mats.ceiling}>
        <cylinderGeometry args={[SKYLIGHT_RADIUS, SKYLIGHT_RADIUS, WELL_HEIGHT, 64, 1, true]} />
      </mesh>
      <SkyDisc y={oculusY + WELL_HEIGHT} />
      <SkylightMuntins y={oculusY + WELL_HEIGHT - 0.06} />
      <LightShaft height={oculusY + WELL_HEIGHT} />
      <DomeBounce />
      <Fireflies area={DUST_AREA} count={40} color="#fff1d6" heights={DUST_HEIGHTS} size={5} brightness={0.35} pulse={false} />

      {/* Limestone dado, entablature and cornice */}
      {room.walls.map((wall) => (
        <group key={wall.index}>
          {/* Dado and rail stop at open doorways (the rail used to run straight across the night hall's door). */}
          {solidSpans(wall, surrounds).map(([from, to]) => (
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
        <Column key={`p${wall.index}`} at={wall.start} material={mats.limestone} geos={column.geos} dims={column.dims} />
      ))}

      {def.doorways.map((door, i) => {
        const to = room.doorLinks[i];
        if (!to) return null;
        const target = getRoom(to);
        const wall = room.walls[door.wall];
        return (
          <Doorway key={`d${i}`} wall={wall} offset={door.offset} width={door.width} height={door.height} title={target.name} subtitle={target.subtitle} fill="open" />
        );
      })}
      {(def.futureDoors ?? []).map((fd, i) => (
        <FutureDoorway key={`f${i}`} wall={room.walls[fd.wall]} door={fd} />
      ))}
      {def.entrance && (
        <Doorway
          wall={room.walls[def.entrance.wall]}
          offset={def.entrance.offset}
          width={def.entrance.width}
          height={def.entrance.height + ENTRANCE_TRANSOM}
          doorHeight={def.entrance.height}
          title={{ zh: SITE.name, en: SITE.name }}
          fill="entrance"
        />
      )}
      {pedestal && <PlanLectern outline={pedestal.outline} />}

      <Sun height={oculusY + WELL_HEIGHT - 0.2} />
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

/**
 * Sunlight bounced off the pale floor: a soft, shadowless glow from below
 * that lights the undersides of the coffers' steps and leaves their upper
 * faces in shade, so the dome reads in relief.
 */
function DomeBounce() {
  const light = useRef<THREE.SpotLight>(null);
  const target = useRef<THREE.Object3D>(null);
  useLayoutEffect(() => {
    if (light.current && target.current) light.current.target = target.current;
  }, []);
  // Aimed straight up from head height, so it reaches the dome and the top of the walls but never the floor.
  return (
    <>
      <object3D ref={target} position={[0, 20, 0]} />
      <spotLight ref={light} position={[0.4, 2.2, 0.8]} color="#ffe6c4" intensity={140} angle={1.3} penumbra={0.7} decay={1.5} />
    </>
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
            // Soft everywhere: faded at the rim, at the floor and where it leaves the oculus, so no edge is ever seen.
            float body = (1.0 - edge) * (1.0 - edge);
            float a = body * smoothstep(0.0, 0.6, vY) * (1.0 - smoothstep(0.8, 1.0, vY)) * 0.035;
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

const canvasTexture = textTexture;

const COMING_SOON: Localized = { zh: '籌備中', en: 'Coming soon' };

/** A gallery still to come: closed doors in a full surround, its name cut over them, a rope before it. */
function FutureDoorway({ wall, door }: { wall: Wall; door: FutureDoor }) {
  const brass = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b8955a', metalness: 1, roughness: 0.28 }), []);
  useEffect(() => () => brass.dispose(), [brass]);
  const W = door.width ?? 2.6;
  const Hd = door.height ?? 3.8;
  return (
    <group>
      <Doorway wall={wall} offset={door.offset} width={W} height={Hd} title={door.label} subtitle={COMING_SOON} muted fill="doors" />
      <Stanchions wall={wall} offset={door.offset} width={W + 0.6} brass={brass} />
    </group>
  );
}

/** Turned brass posts with a weighted foot, and a velvet rope hooked between them. */
function Stanchions({ wall, offset, width, brass }: { wall: Wall; offset: number; width: number; brass: THREE.Material }) {
  const rope = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5e1a22', roughness: 0.95 }), []);
  const post = useMemo(() => {
    // Profile from the floor up: domed foot, collar, slim shaft, ring, urn finial.
    const p: [number, number][] = [
      [0, 0], [0.17, 0], [0.17, 0.015], [0.15, 0.03], [0.1, 0.05], [0.05, 0.07], [0.035, 0.09], [0.03, 0.1],
      [0.018, 0.12], [0.018, 0.84], [0.028, 0.85], [0.028, 0.87], [0.018, 0.88], [0.022, 0.9], [0.04, 0.93],
      [0.042, 0.95], [0.03, 0.98], [0.012, 0.995], [0, 1.0],
    ];
    return new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 32);
  }, []);
  const [ax, az] = pointOnWall(wall, offset - width / 2, 0.75);
  const [bx, bz] = pointOnWall(wall, offset + width / 2, 0.75);
  const curve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(ax, 0.86, az),
        new THREE.Vector3(ax + (bx - ax) * 0.25, 0.7, az + (bz - az) * 0.25),
        new THREE.Vector3((ax + bx) / 2, 0.66, (az + bz) / 2),
        new THREE.Vector3(ax + (bx - ax) * 0.75, 0.7, az + (bz - az) * 0.75),
        new THREE.Vector3(bx, 0.86, bz),
      ]),
    [ax, az, bx, bz],
  );
  useEffect(() => () => (rope.dispose(), post.dispose()), [rope, post]);
  return (
    <group>
      {[
        [ax, az],
        [bx, bz],
      ].map(([x, z]) => (
        <mesh key={x} geometry={post} position={[x, 0, z]} material={brass} castShadow />
      ))}
      <mesh material={rope} castShadow>
        <tubeGeometry args={[curve, 48, 0.026, 10, false]} />
      </mesh>
    </group>
  );
}

/** A lectern of honed dark stone with a bronze-framed top sloped 15° toward the entrance, the plan inlaid. */
function PlanLectern({ outline }: { outline: readonly Vec2[] }) {
  const { cx, cz } = bounds(outline);
  const tex = useMemo(() => planTexture(), []);
  const mats = useMemo(
    () => ({
      stone: new THREE.MeshStandardMaterial({ color: '#4a4440', roughness: 0.4 }),
      bronze: new THREE.MeshStandardMaterial({ color: '#8a6a3e', metalness: 1, roughness: 0.38 }),
      top: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.25 }),
    }),
    [tex],
  );
  useEffect(() => () => (tex.dispose(), Object.values(mats).forEach((m) => m.dispose())), [tex, mats]);
  const tilt = THREE.MathUtils.degToRad(15);
  return (
    <group position={[cx, 0, cz]}>
      {/* Plinth, a slim tapering pier, and a capping slab */}
      <mesh position-y={0.04} material={mats.stone} receiveShadow castShadow>
        <boxGeometry args={[0.8, 0.08, 0.6]} />
      </mesh>
      <mesh position-y={0.1} material={mats.stone} castShadow receiveShadow>
        <boxGeometry args={[0.7, 0.04, 0.5]} />
      </mesh>
      <mesh position-y={0.52} rotation-y={Math.PI / 4} scale={[1, 1, 0.72]} material={mats.stone} castShadow receiveShadow>
        <cylinderGeometry args={[0.36, 0.42, 0.8, 4, 1]} />
      </mesh>
      <mesh position-y={0.94} material={mats.stone} castShadow receiveShadow>
        <boxGeometry args={[0.7, 0.04, 0.5]} />
      </mesh>
      {/* Sloped top, facing south so a visitor coming in reads it upright. */}
      <group position-y={1.0} rotation-x={tilt}>
        <mesh material={mats.bronze} castShadow receiveShadow>
          <boxGeometry args={[1.1, 0.06, 0.8]} />
        </mesh>
        <mesh position-y={0.031} rotation-x={-Math.PI / 2} material={mats.top}>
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
