import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { DECKS, LAGOON, STATIONS } from '../../../content/rooms/ukiyo';
import type { Vec2 } from '../../../content/types';
import { toLocal } from '../../../lib/geometry';
import { useMuseum } from '../../../state/store';
import type { ThemeProps } from '../types';
import { Tag } from './Tag';

/**
 * Gallery II, the floating world — SKELETON. Every block here stands in for
 * a finished piece (named on its card) so the plan can be walked and agreed
 * before anything is modelled: decks, the gatehouse, the frozen wave, the
 * plum island, the great bridge in rain, Mount Fuji on the horizon. Only the
 * sky already follows the stations (each print's hour and weather).
 */

/** Sea level, below the deck tops (0). */
const SEA = -0.6;
/** Fog follows the stations too (mutated every frame, read by Atmosphere). */
export const UKIYO_FOG = { color: '#e9dcc0', density: 0.006 };

/** Live sky colours, blended from the stations nearest the visitor. */
const SKY = { top: new THREE.Color(STATIONS[0].sky[0]), bottom: new THREE.Color(STATIONS[0].sky[1]) };
const scratch = { a: new THREE.Color(), b: new THREE.Color() };

function blendSky(at: Vec2, k: number) {
  let sum = 0;
  const top = scratch.a.setRGB(0, 0, 0);
  const bottom = scratch.b.setRGB(0, 0, 0);
  const c = new THREE.Color();
  for (const s of STATIONS) {
    const d = Math.hypot(at[0] - s.at[0], at[1] - s.at[1]);
    const w = Math.exp(-d / 4.5);
    sum += w;
    top.add(c.set(s.sky[0]).multiplyScalar(w));
    bottom.add(c.set(s.sky[1]).multiplyScalar(w));
  }
  top.multiplyScalar(1 / sum);
  bottom.multiplyScalar(1 / sum);
  SKY.top.lerp(top, k);
  SKY.bottom.lerp(bottom, k);
  UKIYO_FOG.color = `#${SKY.bottom.getHexString()}`;
}

export function UkiyoTheme({ room }: ThemeProps) {
  const { def, placement } = room;
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const eye = useRef<Vec2>([0, -2]);
  const overview = useOverview();

  useFrame(({ camera }, delta) => {
    const s = useMuseum.getState();
    const inside = s.insideRoom && s.currentRoomId === def.id;
    eye.current = toLocal([camera.position.x, camera.position.z], placement);
    blendSky(inside ? eye.current : [0, -2.5], inside ? 1 - Math.exp(-delta * 1.5) : 1);
    if (hemi.current) {
      hemi.current.color.copy(SKY.top).lerp(SKY.bottom, 0.5);
      hemi.current.groundColor.set('#2a4a74');
    }
    if (sun.current) sun.current.color.copy(SKY.bottom).lerp(new THREE.Color('#ffffff'), 0.5);
  });

  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <primitive object={target} position={[0, 0, -20]} />
      <directionalLight ref={sun} target={target} position={[30, 40, 10]} intensity={1.6} />
      <hemisphereLight ref={hemi} intensity={1.1} />

      <Horizon eye={eye} />
      <Lagoon />
      <Decks />
      <Gatehouse />
      <Landing />
      <WaveStation />
      <PlumIsland />
      <GreatBridge />
      <PrintStands room={room} />
      {STATIONS.map((s) => (
        <group key={s.id} position={[s.at[0], 0.02, s.at[1]]}>
          <mesh rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.55, 0.7, 32]} />
            <meshBasicMaterial color="#f5e9c8" />
          </mesh>
          <Tag text={s.name} note="站在這圈裡：眼前的真景 ≈ 畫的構圖" position={[0, 2.6, 0]} height={0.24} range={16} />
        </group>
      ))}
      {overview}
    </group>
  );
}

// ---------------------------------------------------------------------------
// The far world: sky, open sea and Fuji travel with the visitor (inside the
// camera's 80 m far plane), so they read as infinitely far.

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const skyFragment = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uBottom;
  varying vec3 vDir;
  void main() {
    // A woodblock bokashi: the colour stays flat near the horizon, then deepens quickly overhead.
    float t = smoothstep(0.02, 0.45, vDir.y);
    gl_FragColor = vec4(mix(uBottom, uTop, t), 1.0);
    #include <colorspace_fragment>
  }
`;

function Horizon({ eye }: { eye: React.RefObject<Vec2> }) {
  const dome = useRef<THREE.Group>(null);
  const sky = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        uniforms: { uTop: { value: SKY.top }, uBottom: { value: SKY.bottom } },
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  const sea = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1e3f70', roughness: 0.6 }), []);
  const fuji = useMemo(() => new THREE.MeshStandardMaterial({ color: '#a8492d', roughness: 1, fog: false, flatShading: true }), []);
  const snow = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f2eee4', roughness: 1, fog: false, flatShading: true }), []);
  useEffect(() => () => [sky, sea, fuji, snow].forEach((m) => m.dispose()), [sky, sea, fuji, snow]);
  useFrame(() => {
    if (dome.current) dome.current.position.set(eye.current[0], 0, eye.current[1]);
  });
  return (
    <group ref={dome} userData={{ bake: 'skip' }}>
      <mesh material={sky} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[74, 32, 16]} />
      </mesh>
      {/* Inside the far plane (80 m) and finely divided: sea reaching past the far plane, or one huge fan of
          triangles under the camera, drew over the decks or blacked out the frame. */}
      <mesh material={sea} rotation-x={-Math.PI / 2} position-y={SEA} receiveShadow>
        <ringGeometry args={[0.01, 76, 64, 24]} />
      </mesh>
      {/* Mount Fuji: due north, always on the horizon, about 7° high. */}
      <group position={[-6, SEA - 0.5, -68]}>
        <mesh material={fuji} position-y={4.6}>
          <coneGeometry args={[19, 9.2, 40, 1, true]} />
        </mesh>
        <mesh material={snow} position-y={8.0}>
          <coneGeometry args={[3.3, 2.4, 40]} />
        </mesh>
        <Tag text="富士山" note={'永遠在北方地平線（跟著你走，像無限遠）\n每一站的顏色不同：赤富士時通紅、浪裏時藏在浪谷'} position={[0, 12, 0]} height={1.1} range={200} />
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// The walkable world.

const wood = new THREE.MeshStandardMaterial({ color: '#8a6a48', roughness: 0.85 });
const darkWood = new THREE.MeshStandardMaterial({ color: '#4a3424', roughness: 0.8 });
const stone = new THREE.MeshStandardMaterial({ color: '#9a978c', roughness: 0.9 });
const earth = new THREE.MeshStandardMaterial({ color: '#b6a77c', roughness: 1 });
const roof = new THREE.MeshStandardMaterial({ color: '#3b3f45', roughness: 0.7 });

function Slab({ rect, top = 0, material = wood, depth = 0.7 }: { rect: readonly [number, number, number, number]; top?: number; material?: THREE.Material; depth?: number }) {
  const [x0, z0, x1, z1] = rect;
  return (
    <mesh material={material} position={[(x0 + x1) / 2, top - depth / 2, (z0 + z1) / 2]} receiveShadow castShadow>
      <boxGeometry args={[x1 - x0, depth, z1 - z0]} />
    </mesh>
  );
}

function Lagoon() {
  const [x0, z0, x1, z1] = LAGOON;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[(x0 + x1) / 2, SEA + 0.02, (z0 + z1) / 2]}>
        <planeGeometry args={[x1 - x0, z1 - z0]} />
        <meshStandardMaterial color="#3d6c97" roughness={0.5} />
      </mesh>
      {/* Two small boats moored in the lagoon. */}
      {[
        [-5, -14, 0.3],
        [-1.5, -27, -0.5],
      ].map(([x, z, r], i) => (
        <mesh key={i} material={darkWood} position={[x, SEA + 0.2, z]} rotation-y={r}>
          <boxGeometry args={[1.1, 0.4, 4.2]} />
        </mesh>
      ))}
      <Tag text="內海（潟湖）" note={'較淺、較亮的藍；漂著兩艘小舟\n之後：版畫式的波紋線條'} position={[-3.5, 1.4, -20]} />
    </group>
  );
}

function Decks() {
  return (
    <group>
      {Object.entries(DECKS).map(([id, rect]) =>
        id === 'island' ? <Slab key={id} rect={rect} material={earth} depth={1.2} /> : <Slab key={id} rect={rect} depth={0.25} />,
      )}
      {/* Piles under the boardwalks, every 3 m. */}
      {Array.from({ length: 10 }, (_, i) => -8 - i * 2.9).map((z) => (
        <group key={z}>
          {[-11.9, -9.5].map((x) => (
            <mesh key={x} material={darkWood} position={[x, SEA / 2 - 0.2, z]}>
              <cylinderGeometry args={[0.1, 0.1, 1.2]} />
            </mesh>
          ))}
        </group>
      ))}
      <Tag text="木棧道" note="寬 2.6 m，木板；每 6 m 一盞提燈（之後加）" position={[-10.7, 1.9, -11]} />
    </group>
  );
}

/** The gatehouse round the passage of hanging cloth: what the passage looks like from the sea. */
function Gatehouse() {
  const W = 7;
  const L = 8;
  const H = 6.4;
  const door = { w: 4.4, h: 5.6 };
  return (
    <group>
      {/* Sides and back, outside the passage's own walls. */}
      {[-1, 1].map((s) => (
        <mesh key={s} material={darkWood} position={[(s * (W + door.w)) / 4, H / 2, L / 2]}>
          <boxGeometry args={[(W - door.w) / 2, H, L]} />
        </mesh>
      ))}
      <mesh material={darkWood} position={[0, (H + door.h) / 2, L / 2]}>
        <boxGeometry args={[door.w, H - door.h, L]} />
      </mesh>
      {/* A hipped roof, simply a squashed pyramid. */}
      <mesh material={roof} position={[0, H + 1.1, L / 2]} rotation-y={Math.PI / 4} scale={[1, 1, 1.35]}>
        <coneGeometry args={[6.6, 2.2, 4]} />
      </mesh>
      <Tag text="門屋（布簾通道的外殼）" note={'從海上回頭看到的入口建築：深色木構、瓦頂\n門口垂著最後一層浪紋布簾'} position={[0, 8.6, 1]} height={0.5} range={60} />
    </group>
  );
}

function Landing() {
  return (
    <group>
      <mesh material={stone} position={[4.3, 0.35, -2]}>
        <cylinderGeometry args={[0.45, 0.5, 0.7, 16]} />
      </mesh>
      <Tag text="手水鉢（石水盆）" position={[4.3, 1.3, -2]} height={0.24} range={12} />
      {[
        [-4.7, -1.2],
        [4.7, -6.2],
      ].map(([x, z]) => (
        <group key={x} position={[x, 0, z]}>
          <mesh material={stone} position-y={0.8}>
            <boxGeometry args={[0.45, 1.6, 0.45]} />
          </mesh>
          <mesh position-y={1.35}>
            <boxGeometry args={[0.3, 0.25, 0.3]} />
            <meshBasicMaterial color="#ffd89a" />
          </mesh>
        </group>
      ))}
      <Tag text="石燈籠" position={[-4.7, 2.1, -1.2]} height={0.24} range={12} />
      <Tag text="渡口平台" note="出布簾後第一眼：正前方遠處就是赤富士" position={[-3.2, 2.2, -3.5]} height={0.3} range={14} />
    </group>
  );
}

/** The Great Wave, frozen as it breaks over the outer sea, west of the pier; three boats in its trough. */
function WaveStation() {
  const water = useMemo(() => new THREE.MeshStandardMaterial({ color: '#24497f', roughness: 0.5, side: THREE.DoubleSide }), []);
  const foam = useMemo(() => new THREE.MeshStandardMaterial({ color: '#efe9d8', roughness: 0.8 }), []);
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
      <Tag text="巨浪（凝結在碎開的瞬間）" note={'約 12 m 高，浪頭的爪子伸向棧道上方\n從站 W 看過去，富士山正好在浪谷裡'} position={[-23, 14.5, -35]} height={0.55} range={60} />
      <Tag text="押送船 ×3" note="在浪谷裡，跟畫中一樣" position={[-16.5, 1.6, -32.5]} height={0.3} range={30} />
    </group>
  );
}

function PlumIsland() {
  const trunk = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2d211a', roughness: 1 }), []);
  const blossom = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f4e9ea', roughness: 1 }), []);
  const pink = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e6b3b8', roughness: 1 }), []);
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
        <Tag text="臥龍梅" note={'貼地蜿蜒的老梅枝幹，橫在步道前景\n從站 P 透過枝間看賞梅的人＝畫的構圖'} position={[0, 4.4, 0]} height={0.32} range={22} />
      </group>
      {/* Bamboo fence behind the old plum, with the blossom-viewers beyond it. */}
      <mesh material={darkWood} position={[-3, 0.6, -43]}>
        <boxGeometry args={[10, 1.2, 0.08]} />
      </mesh>
      {[-6, -3.5, -1].map((x) => (
        <mesh key={x} position={[x, 0.85, -44]}>
          <capsuleGeometry args={[0.22, 1.1, 4, 8]} />
          <meshStandardMaterial color="#6b6f8a" />
        </mesh>
      ))}
      <Tag text="竹垣＋賞梅人（剪影）" position={[-3.5, 2.3, -43.6]} height={0.26} range={18} />
      <group position={[5.75, 0, -44]}>
        <mesh material={darkWood} position-y={1.2}>
          <boxGeometry args={[3.5, 2.4, 3]} />
        </mesh>
        <mesh material={roof} position-y={2.9} rotation-y={Math.PI / 4}>
          <coneGeometry args={[2.9, 1.2, 4]} />
        </mesh>
        <Tag text="茶屋" note="可坐看梅" position={[0, 4, 0]} height={0.28} range={20} />
      </group>
      <Tag text="梅之島" note={'早春黃昏：天空頂端一條紅帶漸變成白\n地面泥土色、白梅與粉梅'} position={[2, 3.2, -37]} height={0.34} range={30} />
    </group>
  );
}

/** The great bridge (Shin-Ōhashi) back to the landing, under a sudden shower; the far shore of Atake to the east. */
function GreatBridge() {
  const rain = useMemo(() => new THREE.MeshBasicMaterial({ color: '#9aa7b0', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }), []);
  const shore = useMemo(() => new THREE.MeshStandardMaterial({ color: '#45524a', roughness: 1 }), []);
  return (
    <group>
      {/* Railings, open at the bay. */}
      {[
        [2.55, -34, -7],
        [5.45, -34, -23],
        [5.45, -17, -7],
        [7.45, -23, -17],
      ].map(([x, z0, z1], i) => (
        <mesh key={i} material={darkWood} position={[x, 0.5, (z0 + z1) / 2]}>
          <boxGeometry args={[0.1, 1, z1 - z0]} />
        </mesh>
      ))}
      {/* Piers under the bridge. */}
      {Array.from({ length: 7 }, (_, i) => -10 - i * 4).map((z) => (
        <mesh key={z} material={darkWood} position={[4, SEA / 2 - 0.25, z]}>
          <boxGeometry args={[3.2, 1.2, 0.3]} />
        </mesh>
      ))}
      {/* Where it rains: a translucent block for now. */}
      <mesh material={rain} position={[4.5, 4, -20.5]}>
        <boxGeometry args={[7, 8, 19]} />
      </mesh>
      <Tag text="驟雨區" note={'走上橋中段雨就落下：兩組斜線雨絲＋雨聲\n天空頂端壓下一條黑雲'} position={[4.5, 5.2, -14]} height={0.34} range={30} />
      <Tag text="大橋（新大橋）" note="長 27 m、寬 3 m，中段有一處向外突出的觀景台" position={[4, 1.9, -12]} height={0.3} range={24} />
      {/* The far shore of Atake: a low dark band with trees, grey in the rain. */}
      <mesh material={shore} position={[30, SEA + 0.6, -24]}>
        <boxGeometry args={[6, 1.2, 44]} />
      </mesh>
      {[-40, -32, -24, -16, -8].map((z) => (
        <mesh key={z} material={shore} position={[29.5, 2.2, z]}>
          <sphereGeometry args={[1.6, 10, 8]} />
        </mesh>
      ))}
      <Tag text="對岸・安宅" note="雨中只剩灰色剪影（樹林與屋頂）" position={[29, 5, -24]} height={0.5} range={60} />
    </group>
  );
}

/** A scroll stand behind each print: two posts and a crossbar. */
function PrintStands({ room }: ThemeProps) {
  return (
    <group>
      {room.def.paintings.map((p) => {
        const e = p.easel!;
        const station = STATIONS.find((s) => s.paintingId === p.paintingId)!;
        return (
          <group key={p.paintingId} position={[e.at[0], 0, e.at[1]]} rotation-y={e.yaw}>
            {[-0.95, 0.95].map((x) => (
              <mesh key={x} material={darkWood} position={[x, 1.4, -0.12]}>
                <boxGeometry args={[0.09, 2.8, 0.09]} />
              </mesh>
            ))}
            <mesh material={darkWood} position={[0, 2.75, -0.12]}>
              <boxGeometry args={[2.3, 0.09, 0.09]} />
            </mesh>
            <Tag text={`版畫：${station.name.split('・')[1].split('（')[0]}`} note="掛軸架（之後換成真正的掛軸裝裱）" position={[0, 3.3, 0]} height={0.22} range={14} />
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
