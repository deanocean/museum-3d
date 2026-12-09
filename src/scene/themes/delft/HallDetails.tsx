import { useMemo } from 'react';
import * as THREE from 'three';
import { HALL_VIRGINAL, WINDOW_TABLE } from '../../../content/rooms/figurative';
import { SpanishChair } from './HallFurniture';
import { Prop } from './parts';

/**
 * The things Vermeer kept returning to, set about the hall as if their owners
 * had just stepped out: by the street window a table with a pewter jug, a
 * plate and an unfolded letter; against the north wall a virginal under the
 * courtyard picture, its fall board painted with a motto, a lute laid on the
 * chair before it.
 */
export function HallDetails({ oak, brass, ebony }: { oak: THREE.Material; brass: THREE.Material; ebony: THREE.Material }) {
  const mats = useMemo(() => {
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...o });
    return {
      paper: std({ color: '#efe6cf', roughness: 0.9, side: THREE.DoubleSide }),
      leather: std({ color: '#5a2a1c', roughness: 0.6 }),
      cloth: std({ color: '#2f4a6e', roughness: 0.95 }),
      marbled: std({ map: marbledPaper(), roughness: 0.55 }),
      motto: std({ map: mottoBoard(), roughness: 0.5 }),
      keys: std({ map: keyboard(), roughness: 0.4 }),
      soundboard: std({ map: soundboard(), roughness: 0.7 }),
      lute: std({ color: '#9a6a3a', roughness: 0.45 }),
      luteRibs: std({ map: luteRibs(), roughness: 0.4 }),
      dark: std({ color: '#2a1d14', roughness: 0.6 }),
      ink: std({ color: '#141010', roughness: 0.3 }),
    };
  }, []);
  return (
    <group>
      <WindowTable oak={oak} mats={mats} />
      <Virginal ebony={ebony} brass={brass} mats={mats} />
      <SpanishChair position={[HALL_VIRGINAL.center[0] - 0.2, 0, HALL_VIRGINAL.center[1] + 0.85]} rotationY={Math.PI + 0.35} oak={oak} leather={mats.leather} brass={brass} />
      <Lute position={[HALL_VIRGINAL.center[0] - 0.2, 0.49, HALL_VIRGINAL.center[1] + 0.85]} rotationY={0.9} mats={mats} />
    </group>
  );
}
type Mats = Record<'paper' | 'leather' | 'cloth' | 'marbled' | 'motto' | 'keys' | 'soundboard' | 'lute' | 'luteRibs' | 'dark' | 'ink', THREE.MeshStandardMaterial>;

/** A small oak table under the west street window, a blue cloth half over it, the morning's things on it. */
function WindowTable({ oak, mats }: { oak: THREE.Material; mats: Mats }) {
  const { center, width, depth, height } = WINDOW_TABLE;
  return (
    <group position={[center[0], 0, center[1]]}>
      {[
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([sx, sz], i) => (
        <mesh key={i} position={[sx * (width / 2 - 0.05), (height - 0.04) / 2, sz * (depth / 2 - 0.05)]} material={oak} castShadow receiveShadow>
          <cylinderGeometry args={[0.028, 0.034, height - 0.04, 10]} />
        </mesh>
      ))}
      <mesh position={[0, height - 0.12, 0]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[width - 0.08, 0.1, depth - 0.08]} />
      </mesh>
      <mesh position={[0, height - 0.02, 0]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[width, 0.04, depth]} />
      </mesh>
      {/* A blue cloth thrown over the left half and falling over the front edge. */}
      <mesh position={[-width / 4, height + 0.004, 0]} material={mats.cloth} castShadow receiveShadow>
        <boxGeometry args={[width / 2 + 0.04, 0.008, depth + 0.02]} />
      </mesh>
      <mesh position={[-width / 4, height - 0.14, -depth / 2 - 0.012]} rotation-x={0.05} material={mats.cloth} castShadow receiveShadow>
        <boxGeometry args={[width / 2 + 0.04, 0.28, 0.008]} />
      </mesh>
      <Prop id="metal_jug" position={[-0.25, height + 0.008, 0.05]} scale={0.9} edit={(m) => { m.color.set('#b8b4aa'); m.metalness = 0.7; m.roughness = 0.35; }} />
      <Prop id="carved_wooden_plate" position={[0.18, height, 0.05]} />
      {/* The letter, unfolded, its envelope fold still standing; a quill and an inkwell. */}
      <mesh position={[0.2, height + 0.004, -0.12]} rotation={[-Math.PI / 2, 0, 2.9]} material={mats.paper} castShadow receiveShadow>
        <planeGeometry args={[0.2, 0.28]} />
      </mesh>
      <mesh position={[0.36, height + 0.03, -0.02]} rotation={[-Math.PI / 2 + 0.5, 0, 0.3]} material={mats.paper} castShadow receiveShadow>
        <planeGeometry args={[0.14, 0.09]} />
      </mesh>
      <mesh position={[0.38, height + 0.025, -0.18]} material={mats.ink} castShadow>
        <cylinderGeometry args={[0.025, 0.03, 0.05, 12]} />
      </mesh>
      <mesh position={[0.3, height + 0.05, -0.2]} rotation={[0.2, 0, 1.15]} material={mats.paper} castShadow>
        <coneGeometry args={[0.012, 0.3, 6]} />
      </mesh>
    </group>
  );
}

/**
 * A Flemish virginal on its trestle, as in The Music Lesson: a black case with
 * marbled paper on its front, the keyboard set in on the left, the lid shut,
 * and the fall board propped against the stand with its Latin motto.
 */
function Virginal({ ebony, brass, mats }: { ebony: THREE.Material; brass: THREE.Material; mats: Mats }) {
  const { center, length, depth, height } = HALL_VIRGINAL;
  const caseH = 0.27;
  const base = height - caseH;
  return (
    <group position={[center[0], 0, center[1]]}>
      {/* Trestle stand: turned legs, a low rail. */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * (length / 2 - 0.12), base / 2, sz * (depth / 2 - 0.08)]} material={ebony} castShadow receiveShadow>
            <cylinderGeometry args={[0.028, 0.04, base, 10]} />
          </mesh>
        )),
      )}
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * (length / 2 - 0.12), 0.14, 0]} material={ebony} castShadow>
          <boxGeometry args={[0.05, 0.05, depth - 0.12]} />
        </mesh>
      ))}
      <mesh position={[0, 0.14, 0]} material={ebony} castShadow>
        <boxGeometry args={[length - 0.24, 0.04, 0.04]} />
      </mesh>
      {/* The case: back, ends and bottom in black; marbled paper on the front; the lid shut. */}
      <mesh position={[0, base + caseH / 2, -0.02]} material={ebony} castShadow receiveShadow>
        <boxGeometry args={[length, caseH, depth - 0.04]} />
      </mesh>
      <mesh position={[0.17, base + caseH / 2, depth / 2 - 0.035]} material={mats.marbled} receiveShadow>
        <boxGeometry args={[length - 0.36 - 0.06, caseH - 0.04, 0.012]} />
      </mesh>
      {/* Keyboard well on the left of the front. */}
      <mesh position={[-length / 2 + 0.3, base + 0.07, depth / 2 - 0.08]} material={mats.dark}>
        <boxGeometry args={[0.56, 0.02, 0.16]} />
      </mesh>
      <mesh position={[-length / 2 + 0.3, base + 0.085, depth / 2 - 0.06]} rotation-x={-Math.PI / 2} material={mats.keys}>
        <planeGeometry args={[0.52, 0.12]} />
      </mesh>
      {/* Lid, shut, and a soundboard rose glimpsed through the gap under the raised flap. */}
      <mesh position={[0, height + 0.012, -0.02]} material={ebony} castShadow receiveShadow>
        <boxGeometry args={[length + 0.02, 0.024, depth - 0.02]} />
      </mesh>
      <mesh position={[0.25, height + 0.026, -0.02]} rotation-x={-Math.PI / 2} material={mats.soundboard}>
        <planeGeometry args={[length - 0.7, depth - 0.12]} />
      </mesh>
      {/* Brass corner fittings. */}
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * (length / 2 + 0.005), height - 0.02, depth / 2 - 0.04]} material={brass}>
          <boxGeometry args={[0.012, 0.05, 0.05]} />
        </mesh>
      ))}
      {/* The fall board, taken off and leant against the stand, its motto toward the room. */}
      <mesh position={[0.25, 0.34, depth / 2 + 0.05]} rotation-x={-0.22} material={mats.motto} castShadow receiveShadow>
        <boxGeometry args={[length - 0.5, 0.2, 0.012]} />
      </mesh>
    </group>
  );
}

/** A lute laid on the chair seat: a ribbed pear-shaped back, a short neck, the pegbox bent back. */
function Lute({ position, rotationY, mats }: { position: [number, number, number]; rotationY: number; mats: Mats }) {
  const back = useMemo(() => {
    const g = new THREE.SphereGeometry(0.17, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    g.scale(1, 0.55, 1.45);
    return g;
  }, []);
  return (
    <group position={position} rotation-y={rotationY}>
      {/* Lying on its back, face up: the bowl underneath. */}
      <mesh geometry={back} rotation-x={Math.PI} position={[0, 0.095, 0]} material={mats.luteRibs} castShadow receiveShadow />
      <mesh position={[0, 0.0965, 0]} scale={[0.17, 1, 0.245]} rotation-x={-Math.PI / 2} material={mats.lute} receiveShadow>
        <circleGeometry args={[1, 32]} />
      </mesh>
      <mesh position={[0, 0.098, -0.03]} rotation-x={-Math.PI / 2} material={mats.dark}>
        <circleGeometry args={[0.035, 20]} />
      </mesh>
      <mesh position={[0, 0.1, -0.36]} material={mats.dark} castShadow>
        <boxGeometry args={[0.055, 0.025, 0.26]} />
      </mesh>
      <mesh position={[0, 0.07, -0.53]} rotation-x={-0.9} material={mats.dark} castShadow>
        <boxGeometry args={[0.05, 0.02, 0.16]} />
      </mesh>
      <mesh position={[0, 0.1, 0.13]} material={mats.dark}>
        <boxGeometry args={[0.1, 0.012, 0.02]} />
      </mesh>
    </group>
  );
}

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function rand(seed: number) {
  let a = seed;
  return () => ((a = (a * 16807) % 2147483647) - 1) / 2147483646;
}

/** Blue-grey marbled paper, combed in veins, as on Flemish virginal cases. */
function marbledPaper() {
  return canvas(1024, 160, (c) => {
    const r = rand(7);
    c.fillStyle = '#6f7d86';
    c.fillRect(0, 0, 1024, 160);
    for (let i = 0; i < 220; i++) {
      c.strokeStyle = `rgba(${r() < 0.5 ? '220,214,196' : '38,46,58'},${0.15 + r() * 0.3})`;
      c.lineWidth = 1 + r() * 5;
      c.beginPath();
      let x = r() * 1024;
      let y = r() * 160;
      c.moveTo(x, y);
      for (let k = 0; k < 8; k++) {
        x += (r() - 0.3) * 40;
        y += (r() - 0.5) * 18;
        c.lineTo(x, y);
      }
      c.stroke();
    }
    // A gilt border.
    c.strokeStyle = '#b8954e';
    c.lineWidth = 6;
    c.strokeRect(4, 4, 1016, 152);
  });
}

/** The fall board: the Music Lesson's motto in gold capitals on black. */
function mottoBoard() {
  return canvas(1024, 160, (c) => {
    c.fillStyle = '#17130f';
    c.fillRect(0, 0, 1024, 160);
    c.strokeStyle = '#8c7240';
    c.lineWidth = 4;
    c.strokeRect(10, 10, 1004, 140);
    c.fillStyle = '#c9a96a';
    c.font = 'bold 50px Georgia, serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('MVSICA LETITIÆ CO MES', 512, 56);
    c.font = 'bold 50px Georgia, serif';
    c.fillText('MEDICINA DOLORVM', 512, 112);
  });
}

/** Boxwood naturals with dark sharps. */
function keyboard() {
  return canvas(512, 96, (c) => {
    c.fillStyle = '#e6d9b8';
    c.fillRect(0, 0, 512, 96);
    const n = 27;
    for (let i = 0; i <= n; i++) {
      c.fillStyle = '#7a6a50';
      c.fillRect((i * 512) / n, 0, 1.5, 96);
    }
    const sharps = [1, 2, 4, 5, 6];
    for (let i = 0; i < n; i++) {
      if (!sharps.includes(i % 7)) continue;
      c.fillStyle = '#1b1410';
      c.fillRect((i * 512) / n - 5, 0, 10, 56);
    }
  });
}

/** Painted soundboard: pale wood with flowers and a gilt rose. */
function soundboard() {
  return canvas(512, 160, (c) => {
    const r = rand(19);
    c.fillStyle = '#d9c49a';
    c.fillRect(0, 0, 512, 160);
    for (let i = 0; i < 26; i++) {
      c.fillStyle = ['#b8463a', '#3d5f8a', '#e0c35a', '#5d7a42'][Math.floor(r() * 4)];
      c.globalAlpha = 0.7;
      c.beginPath();
      c.arc(r() * 512, r() * 160, 3 + r() * 6, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    c.strokeStyle = '#a8833c';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(330, 80, 26, 0, Math.PI * 2);
    c.stroke();
  });
}

/** The lute's back: narrow ribs of light and dark wood. */
function luteRibs() {
  return canvas(512, 64, (c) => {
    for (let i = 0; i < 22; i++) {
      c.fillStyle = i % 2 ? '#8a5a2e' : '#b58550';
      c.fillRect((i * 512) / 22, 0, 512 / 22 + 1, 64);
      c.fillStyle = '#3a2412';
      c.fillRect((i * 512) / 22, 0, 1.5, 64);
    }
  });
}
