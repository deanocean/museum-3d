import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../../../state/store';
import type { Passage } from '../../../world/world';
import { introTexture } from '../../Passage';
import { Tag } from './Tag';

/**
 * The way into the floating world — SKELETON: a dim gatehouse hall hung with
 * layer after layer of dyed cloth, each layer a different traditional
 * pattern and colour, from the warm colours near the lobby to the indigo
 * wave patterns at the sea's side. The strips swing aside as one walks
 * through them; their gaps never line up, so neither end shows through.
 * For now every strip is a flat colour with its pattern's name on it.
 *
 * Local frame: +z runs from the lobby (a) to the sea (b).
 */

interface Layer {
  /** Metres from the lobby end. */
  z: number;
  name: string;
  /** Cloth colour. */
  color: string;
  /** Pattern colour (the name is written in it for now). */
  ink: string;
  /** Strip centres across the passage, and their width. */
  strips: number[];
  stripW: number;
  /** Bottom edge above the floor (noren hang short, bolts of cloth nearly to the floor). */
  bottom: number;
  top: number;
}

const FULL = [-1.65, -0.55, 0.55, 1.65];
const HALF = [-1.1, 0, 1.1];

const LAYERS: Layer[] = [
  { z: 0.45, name: '暖簾・藍染 白浪紋', color: '#24365c', ink: '#f2ecdc', strips: [-0.87, 0, 0.87], stripW: 0.84, bottom: 2.2, top: 3.75 },
  { z: 1.4, name: '麻の葉・柿色', color: '#c0643a', ink: '#f6e6cc', strips: FULL, stripW: 1.04, bottom: 0.25, top: 5.4 },
  { z: 2.35, name: '七寶・山吹黃', color: '#d6a640', ink: '#5a3a18', strips: HALF, stripW: 1.04, bottom: 0.25, top: 5.4 },
  { z: 3.3, name: '矢絣・江戶紫', color: '#6a4c84', ink: '#f1e6f2', strips: FULL, stripW: 1.04, bottom: 0.25, top: 5.4 },
  { z: 4.25, name: '櫻花流水・紅', color: '#b83a44', ink: '#f8e3e6', strips: HALF, stripW: 1.04, bottom: 0.25, top: 5.4 },
  { z: 5.2, name: '雲紋・淺蔥', color: '#4f9aa6', ink: '#eef7f4', strips: FULL, stripW: 1.04, bottom: 0.25, top: 5.4 },
  { z: 6.15, name: '青海波・藍', color: '#1f3f73', ink: '#dfe8f2', strips: HALF, stripW: 1.04, bottom: 0.25, top: 5.4 },
  { z: 7.35, name: '北齋浪・白底藍浪（最後一層）', color: '#e9e1c9', ink: '#1f3d6b', strips: [-1.1, 1.1], stripW: 2.14, bottom: 0.25, top: 5.5 },
];

/** Strips swing aside within this many metres of the visitor. */
const REACH = 0.9;

function stripTexture(layer: Layer) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = layer.color;
  ctx.fillRect(0, 0, 256, 1024);
  ctx.fillStyle = layer.ink;
  ctx.font = '600 44px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  // The pattern's name, written down the strip as on a shop's noren.
  const name = layer.name.split('・')[0];
  [...name].forEach((ch, i) => ctx.fillText(ch, 128, 160 + i * 56));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function CurtainPassage({ passage }: { passage: Passage }) {
  const { a, b, width: w, height: h, length: L, rotationY, leadsTo, doorWidths } = passage;
  const id = leadsTo.def.id;
  const mats = useMemo(
    () => ({
      floor: new THREE.MeshStandardMaterial({ color: '#3a2a1e', roughness: 0.7 }),
      wall: new THREE.MeshStandardMaterial({ color: '#1d1a17', roughness: 0.95 }),
      beam: new THREE.MeshStandardMaterial({ color: '#2a1e15', roughness: 0.8 }),
      strips: LAYERS.map((l) => new THREE.MeshStandardMaterial({ map: stripTexture(l), side: THREE.DoubleSide, roughness: 1 })),
    }),
    [],
  );
  useEffect(
    () => () => {
      mats.floor.dispose();
      mats.wall.dispose();
      mats.beam.dispose();
      mats.strips.forEach((m) => (m.map?.dispose(), m.dispose()));
    },
    [mats],
  );
  const intro = useMemo(() => introTexture(leadsTo.def.name.zh, leadsTo.def.subtitle.zh, leadsTo.def.intro), [leadsTo]);
  useEffect(() => () => intro.dispose(), [intro]);

  // Every strip hangs from a pivot at its top; the pivots swing as the visitor passes.
  const pivots = useRef<(THREE.Group | null)[]>([]);
  const origin = useMemo(() => new THREE.Vector2(a[0], a[1]), [a]);
  const along = useMemo(() => new THREE.Vector2(b[0] - a[0], b[1] - a[1]).normalize(), [a, b]);
  const last = useRef<{ approach: string | null; door: string | null }>({ approach: null, door: null });
  const swing = useRef<number[]>([]);
  const side = useRef<number[]>([]);
  useFrame((state, delta) => {
    const p = state.camera.position;
    const dx = p.x - origin.x;
    const dz = p.z - origin.y;
    const s = dx * along.x + dz * along.y;
    // Across: positive to the right walking toward the sea.
    const across = dx * along.y - dz * along.x;
    const inside = Math.abs(across) < w / 2 + 0.2 && s > -0.1 && s < L + 0.1;
    // The sea world is already there behind the cloth from the middle of the hall on; the lobby stays until then.
    const approach = inside || (s > -5 && s <= 0 && Math.abs(across) < w / 2 + 2) ? id : null;
    const atDoor = inside && s > L * 0.45 ? id : null;
    if (approach !== last.current.approach || atDoor !== last.current.door) {
      last.current = { approach, door: atDoor };
      useMuseum.setState({ approachOf: approach, atDoorOf: atDoor });
    }

    let k = 0;
    LAYERS.forEach((layer) =>
      layer.strips.forEach((x) => {
        const g = pivots.current[k];
        const near = inside ? Math.max(0, 1 - Math.hypot(s - layer.z, across - x) / REACH) : 0;
        // Which side the visitor comes from, fixed while they push through, so the cloth swings on ahead of them.
        if (near < 0.05) side.current[k] = Math.sign(s - layer.z) || -1;
        // Pushed forward the way one walks, a little more on the side one brushes past.
        const target = near * near * (3 - 2 * near) * 1.1;
        const cur = (swing.current[k] ??= 0);
        swing.current[k] = cur + (target - cur) * (1 - Math.exp(-delta * (target > cur ? 10 : 2.5)));
        if (g) g.rotation.x = swing.current[k] * (side.current[k] ?? -1);
        k++;
      }),
    );
  });

  const mid: [number, number, number] = [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2];
  const lobbyDoor = { w: doorWidths[0], h: 3.8 };
  let k = 0;
  return (
    <group position={mid} rotation-y={rotationY}>
      <mesh rotation-x={-Math.PI / 2} material={mats.floor} receiveShadow>
        <planeGeometry args={[w, L]} />
      </mesh>
      {[1, -1].map((s) => (
        <mesh key={s} position={[(s * w) / 2, h / 2, 0]} rotation-y={(-s * Math.PI) / 2} material={mats.wall}>
          <planeGeometry args={[L, h]} />
        </mesh>
      ))}
      <mesh position={[0, h, 0]} rotation-x={Math.PI / 2} material={mats.wall}>
        <planeGeometry args={[w, L]} />
      </mesh>
      {/* The lobby end: a dark wall round the lobby's smaller doorway. */}
      <group position-z={-L / 2 + 0.01}>
        {[1, -1].map((s) => (
          <mesh key={s} position={[(s * (w + lobbyDoor.w)) / 4, h / 2, 0]} material={mats.wall}>
            <planeGeometry args={[(w - lobbyDoor.w) / 2, h]} />
          </mesh>
        ))}
        <mesh position={[0, (h + lobbyDoor.h) / 2, 0]} material={mats.wall}>
          <planeGeometry args={[lobbyDoor.w, h - lobbyDoor.h]} />
        </mesh>
      </group>
      {/* The gallery's name and introduction, on the wall beside the first noren. */}
      <mesh position={[w / 2 - 0.01, 1.7, -L / 2 + 0.95]} rotation-y={-Math.PI / 2}>
        <planeGeometry args={[0.85, 0.53]} />
        <meshBasicMaterial map={intro} transparent toneMapped={false} />
      </mesh>

      {LAYERS.map((layer, li) => (
        <group key={li} position-z={-L / 2 + layer.z}>
          {/* The rail the layer hangs from. */}
          <mesh position-y={layer.top + 0.05} material={mats.beam}>
            <boxGeometry args={[w, 0.08, 0.08]} />
          </mesh>
          {layer.strips.map((x) => {
            const i = k++;
            const len = layer.top - layer.bottom;
            return (
              <group key={x} ref={(g) => void (pivots.current[i] = g)} position={[x, layer.top, 0]}>
                <mesh position-y={-len / 2} material={mats.strips[li]}>
                  <planeGeometry args={[layer.stripW, len]} />
                </mesh>
              </group>
            );
          })}
          <Tag text={`布簾 ${li + 1}：${layer.name}`} position={[0, layer.top + 0.25, 0]} height={0.13} range={4} />
        </group>
      ))}
    </group>
  );
}
