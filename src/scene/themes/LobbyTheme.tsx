import { MeshReflectorMaterial, Sparkles } from '@react-three/drei';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { FutureDoor, Localized } from '../../content/types';
import { pointOnWall, type Wall } from '../../lib/geometry';
import { marble, plaster, woodPlanks, wrapText } from '../../lib/proceduralTextures';
import { outlineGeometry } from '../../lib/uvPlane';
import { useMuseum } from '../../state/store';
import { PASSAGES } from '../../world/layout';
import { WORLD } from '../../world/world';
import { RoomShell, WallStrip } from '../RoomShell';
import type { ThemeProps } from './types';

const SKYLIGHT_RADIUS = 2.6;
const WELL_HEIGHT = 1.6;

/**
 * The rotunda: warm plaster, polished cream marble, pilasters at every corner,
 * daylight falling from a round skylight onto a plan of the museum.
 */
export function LobbyTheme({ room }: ThemeProps) {
  const quality = useMuseum((s) => s.quality);
  const { def } = room;
  const H = def.wallHeight;

  const mats = useMemo(() => {
    const wall = plaster('#e6dfd2', 3, 0.06);
    const floor = marble('#ede7dc', '#b9ad98', 11);
    floor.map.repeat.set(1, 1);
    return {
      wall: new THREE.MeshStandardMaterial({ map: wall.map, roughnessMap: wall.roughness, roughness: 1 }),
      stone: new THREE.MeshStandardMaterial({ color: '#d8cfbe', roughness: 0.55 }),
      darkStone: new THREE.MeshStandardMaterial({ color: '#4d463e', roughness: 0.3 }),
      ceiling: new THREE.MeshStandardMaterial({ map: wall.map, roughness: 1, side: THREE.BackSide }),
      floorMap: floor.map,
      floorRough: floor.roughness,
    };
  }, []);

  const floor = useMemo(() => outlineGeometry(def.polygon, 4), [def.polygon]);
  const ceiling = useMemo(() => {
    const hole = new THREE.Path();
    hole.absarc(0, 0, SKYLIGHT_RADIUS, 0, Math.PI * 2, true);
    return outlineGeometry(def.polygon, 3, [hole]);
  }, [def.polygon]);

  const doorSigns = useMemo(
    () =>
      def.doorways.map((door, i) => {
        const link = PASSAGES.find(
          (p) => (p.from.roomId === def.id && p.from.doorway === i) || (p.to.roomId === def.id && p.to.doorway === i),
        );
        const otherId = link && (link.from.roomId === def.id ? link.to.roomId : link.from.roomId);
        const other = WORLD.rooms.find((r) => r.def.id === otherId)?.def;
        return { door, wall: room.walls[door.wall], name: other?.name, subtitle: other?.subtitle };
      }),
    [def, room.walls],
  );

  return (
    <RoomShell
      room={room}
      wallMaterial={mats.wall}
      wallTile={3}
      skirting={{ material: mats.darkStone, height: 0.22 }}
      architrave={{ material: mats.stone, width: 0.22 }}
    >
      {/* Floor */}
      <mesh geometry={floor} receiveShadow>
        {quality === 'high' ? (
          <MeshReflectorMaterial
            map={mats.floorMap}
            roughnessMap={mats.floorRough}
            roughness={0.35}
            metalness={0}
            mirror={0.35}
            mixStrength={0.9}
            mixBlur={1.2}
            blur={[400, 120]}
            resolution={1024}
            depthScale={0}
          />
        ) : (
          <meshStandardMaterial map={mats.floorMap} roughnessMap={mats.floorRough} roughness={0.4} />
        )}
      </mesh>

      {/* Ceiling with the skylight well */}
      <mesh geometry={ceiling} position-y={H} material={mats.ceiling} receiveShadow />
      <mesh position-y={H + WELL_HEIGHT / 2} material={mats.ceiling}>
        <cylinderGeometry args={[SKYLIGHT_RADIUS, SKYLIGHT_RADIUS, WELL_HEIGHT, 64, 1, true]} />
      </mesh>
      <mesh position-y={H + WELL_HEIGHT} rotation-x={Math.PI / 2}>
        <circleGeometry args={[SKYLIGHT_RADIUS, 64]} />
        <meshBasicMaterial color={new THREE.Color('#eef4ff').multiplyScalar(2.2)} toneMapped={false} />
      </mesh>
      <SkylightMuntins y={H + WELL_HEIGHT - 0.05} />
      <LightShaft height={H + WELL_HEIGHT} />
      <Sparkles count={60} scale={[SKYLIGHT_RADIUS * 1.6, H - 0.5, SKYLIGHT_RADIUS * 1.6]} position-y={H / 2} size={1.4} speed={0.08} opacity={0.4} color="#fff4dc" />

      {/* Cornice and dado rail */}
      {room.walls.map((wall) => (
        <group key={wall.index}>
          <WallStrip wall={wall} from={-wall.length / 2} to={wall.length / 2} y={H - 0.16} height={0.32} depth={0.14} material={mats.stone} />
          <WallStrip wall={wall} from={-wall.length / 2} to={wall.length / 2} y={H - 0.42} height={0.06} depth={0.08} material={mats.stone} />
        </group>
      ))}

      {room.walls.map((wall) => (
        <Pilaster key={`p${wall.index}`} at={wall.start} height={H} material={mats.stone} />
      ))}

      {doorSigns.map(
        ({ door, wall, name, subtitle }, i) =>
          name && <Sign key={i} wall={wall} offset={door.offset} y={door.height + 0.75} title={name} subtitle={subtitle} />,
      )}
      {(def.futureDoors ?? []).map((fd, i) => (
        <FutureDoorway key={i} wall={room.walls[fd.wall]} door={fd} stone={mats.stone} />
      ))}
      <EntranceDoors wall={room.walls[4]} stone={mats.stone} />
      <PlanPedestal />

      <Skylight height={H + WELL_HEIGHT - 0.2} />
      <hemisphereLight color="#fff3e0" groundColor="#8c7d68" intensity={0.9} />
      <ambientLight color="#fff6ea" intensity={0.12} />
    </RoomShell>
  );
}

function Skylight({ height }: { height: number }) {
  const light = useRef<THREE.SpotLight>(null);
  const target = useRef<THREE.Object3D>(null);
  useLayoutEffect(() => {
    if (light.current && target.current) light.current.target = target.current;
  }, []);
  return (
    <>
      <object3D ref={target} position={[0.6, 0, 0.9]} />
      <spotLight
        ref={light}
        position={[-0.4, height, -0.6]}
        color="#fff1dc"
        intensity={420}
        angle={0.62}
        penumbra={0.9}
        decay={2}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0003}
      />
    </>
  );
}

/** Soft cone of light from the skylight to the floor, additive and very faint. */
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
            float edge = pow(1.0 - abs(dot(normalize(vN), vView)), 1.5);
            float a = (1.0 - edge) * smoothstep(0.0, 0.6, vY) * 0.045;
            gl_FragColor = vec4(uColor * a, 1.0);
          }`,
      }),
    [],
  );
  return (
    <mesh position={[0.1, height / 2, 0.15]} rotation={[0.06, 0, -0.04]} material={material}>
      <cylinderGeometry args={[SKYLIGHT_RADIUS * 0.92, SKYLIGHT_RADIUS * 1.15, height, 48, 1, true]} />
    </mesh>
  );
}

function SkylightMuntins({ y }: { y: number }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3a3833', metalness: 0.6, roughness: 0.4 }), []);
  return (
    <group position-y={y}>
      {[0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4].map((a) => (
        <mesh key={a} rotation-y={a} material={mat}>
          <boxGeometry args={[SKYLIGHT_RADIUS * 2, 0.06, 0.05]} />
        </mesh>
      ))}
      <mesh rotation-x={Math.PI / 2} material={mat}>
        <torusGeometry args={[SKYLIGHT_RADIUS * 0.55, 0.03, 8, 64]} />
      </mesh>
    </group>
  );
}

/** Half-round pilaster with base and capital, set into a corner. */
function Pilaster({ at, height, material }: { at: readonly [number, number]; height: number; material: THREE.Material }) {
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

function textTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const SERIF = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';

/** Engraved-look sign above a doorway. */
function Sign({ wall, offset, y, title, subtitle }: { wall: Wall; offset: number; y: number; title: Localized; subtitle?: Localized }) {
  const tex = useMemo(
    () =>
      textTexture(1600, 360, (ctx, w, h) => {
        ctx.fillStyle = '#2a251f';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#b8955a';
        ctx.lineWidth = 6;
        ctx.strokeRect(18, 18, w - 36, h - 36);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e3c88f';
        ctx.font = `600 118px ${SERIF}`;
        ctx.fillText(title.zh, w / 2, 170);
        if (subtitle) {
          ctx.font = `58px ${SERIF}`;
          ctx.fillStyle = '#c9b48a';
          ctx.fillText(subtitle.zh, w / 2, 280);
        }
      }),
    [title, subtitle],
  );
  const [x, z] = pointOnWall(wall, offset, 0.03);
  return (
    <mesh position={[x, y, z]} rotation-y={wall.facingAngle}>
      <planeGeometry args={[2.6, 0.585]} />
      <meshStandardMaterial map={tex} roughness={0.5} metalness={0.2} />
    </mesh>
  );
}

/** Closed double doors in a stone surround, with a plaque naming the gallery to come. */
function FutureDoorway({ wall, door, stone }: { wall: Wall; door: FutureDoor; stone: THREE.Material }) {
  const wood = useMemo(() => {
    const t = woodPlanks('#4a3324', 41, 2);
    t.map.repeat.set(1, 1);
    return new THREE.MeshStandardMaterial({ map: t.map, roughnessMap: t.roughness, roughness: 0.7 });
  }, []);
  const brass = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b08d4f', metalness: 1, roughness: 0.3 }), []);
  const W = 2.6;
  const Hd = 3.8;
  const parts: { from: number; to: number; y: number; h: number; d: number; m: THREE.Material }[] = [
    { from: door.offset - W / 2 - 0.22, to: door.offset - W / 2, y: Hd / 2, h: Hd, d: 0.06, m: stone },
    { from: door.offset + W / 2, to: door.offset + W / 2 + 0.22, y: Hd / 2, h: Hd, d: 0.06, m: stone },
    { from: door.offset - W / 2 - 0.22, to: door.offset + W / 2 + 0.22, y: Hd + 0.11, h: 0.22, d: 0.07, m: stone },
    { from: door.offset - W / 2, to: door.offset - 0.01, y: Hd / 2, h: Hd, d: 0.025, m: wood },
    { from: door.offset + 0.01, to: door.offset + W / 2, y: Hd / 2, h: Hd, d: 0.025, m: wood },
  ];
  return (
    <group>
      {parts.map((p, i) => (
        <WallStrip key={i} wall={wall} from={p.from} to={p.to} y={p.y} height={p.h} depth={p.d} material={p.m} />
      ))}
      {[-0.12, 0.12].map((dx) => (
        <WallStrip key={dx} wall={wall} from={door.offset + dx - 0.02} to={door.offset + dx + 0.02} y={1.1} height={0.4} depth={0.06} material={brass} />
      ))}
      <Sign wall={wall} offset={door.offset} y={Hd + 0.75} title={door.label} />
    </group>
  );
}

/** The museum's front doors on the south wall: tall, closed, daylight through the transom. */
function EntranceDoors({ wall, stone }: { wall: Wall; stone: THREE.Material }) {
  const bronze = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3b2f22', metalness: 0.8, roughness: 0.45 }), []);
  const glow = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4e0').multiplyScalar(1.6), toneMapped: false }), []);
  const W = 3.2;
  const Hd = 4.4;
  const [tx, tz] = pointOnWall(wall, 0, 0.012);
  return (
    <group>
      <WallStrip wall={wall} from={-W / 2 - 0.3} to={-W / 2} y={(Hd + 1.2) / 2} height={Hd + 1.2} depth={0.08} material={stone} />
      <WallStrip wall={wall} from={W / 2} to={W / 2 + 0.3} y={(Hd + 1.2) / 2} height={Hd + 1.2} depth={0.08} material={stone} />
      <WallStrip wall={wall} from={-W / 2 - 0.3} to={W / 2 + 0.3} y={Hd + 1.35} height={0.3} depth={0.09} material={stone} />
      <WallStrip wall={wall} from={-W / 2} to={-0.01} y={Hd / 2} height={Hd} depth={0.03} material={bronze} />
      <WallStrip wall={wall} from={0.01} to={W / 2} y={Hd / 2} height={Hd} depth={0.03} material={bronze} />
      <WallStrip wall={wall} from={-W / 2} to={W / 2} y={Hd + 0.08} height={0.12} depth={0.05} material={stone} />
      <mesh position={[tx, Hd + 0.65, tz]} rotation-y={wall.facingAngle} material={glow}>
        <planeGeometry args={[W, 0.9]} />
      </mesh>
    </group>
  );
}

/** A low drum at the centre of the rotunda with the museum plan on top. */
function PlanPedestal() {
  const tex = useMemo(() => planTexture(), []);
  const stone = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3f3932', roughness: 0.35 }), []);
  return (
    <group>
      <mesh position-y={0.47} material={stone} castShadow receiveShadow>
        <cylinderGeometry args={[1.05, 1.15, 0.94, 64]} />
      </mesh>
      <mesh position-y={0.945} rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[1.0, 64]} />
        <meshStandardMaterial map={tex} roughness={0.4} metalness={0.1} />
      </mesh>
    </group>
  );
}

/** Draws the floor plan from WORLD, so the map stays right as rooms are added. */
function planTexture(): THREE.Texture {
  return textTexture(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#26221d';
    ctx.fillRect(0, 0, w, h);
    const pts = WORLD.rooms.flatMap((r) => r.worldPolygon);
    const minX = Math.min(...pts.map((p) => p[0]));
    const maxX = Math.max(...pts.map((p) => p[0]));
    const minZ = Math.min(...pts.map((p) => p[1]));
    const maxZ = Math.max(...pts.map((p) => p[1]));
    const span = Math.max(maxX - minX, maxZ - minZ) * 1.25;
    const scale = (w * 0.62) / span;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const P = (x: number, z: number) => [w / 2 + (x - cx) * scale, h / 2 + (z - cz) * scale] as const;

    ctx.strokeStyle = '#c9a76a';
    ctx.lineWidth = 6;
    ctx.fillStyle = 'rgba(201,167,106,0.08)';
    for (const r of WORLD.rooms) {
      ctx.beginPath();
      r.worldPolygon.forEach(([x, z], i) => (i ? ctx.lineTo(...P(x, z)) : ctx.moveTo(...P(x, z))));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    for (const p of WORLD.passages) {
      ctx.strokeStyle = '#26221d';
      ctx.lineWidth = p.width * scale;
      ctx.beginPath();
      ctx.moveTo(...P(p.a[0], p.a[1]));
      ctx.lineTo(...P(p.b[0], p.b[1]));
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ead7ae';
    for (const r of WORLD.rooms) {
      const c = r.worldPolygon.reduce((a, p) => [a[0] + p[0] / r.worldPolygon.length, a[1] + p[1] / r.worldPolygon.length], [0, 0]);
      const [x, y] = P(c[0], c[1]);
      ctx.font = `600 40px ${SERIF}`;
      ctx.fillText(r.def.name.zh.replace(/^.*　/, ''), x, y);
      ctx.font = `28px ${SERIF}`;
      ctx.fillStyle = '#b9a47c';
      ctx.fillText(r.def.subtitle.zh, x, y + 40);
      ctx.fillStyle = '#ead7ae';
    }
    ctx.font = `600 44px ${SERIF}`;
    ctx.fillStyle = '#ead7ae';
    const lines = wrapText(ctx, '館內平面圖', w);
    ctx.fillText(lines[0], w / 2, 90);
    // Circle edge
    ctx.strokeStyle = '#8a7350';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 8, 0, Math.PI * 2);
    ctx.stroke();
  });
}
