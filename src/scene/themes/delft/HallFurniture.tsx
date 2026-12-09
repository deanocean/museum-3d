import { useMemo } from 'react';
import * as THREE from 'three';
import { HALL_TABLE } from '../../../content/rooms/figurative';
import { Prop } from './parts';

/**
 * Furniture of the front hall, as Vermeer and de Hooch painted it: a table
 * covered with a Turkish carpet, a candlestick and a letter left on it, and
 * a Spanish chair with brass-headed posts pushed back as if someone had just
 * risen from it.
 */
export function HallFurniture({ oak, brass }: { oak: THREE.Material; brass: THREE.Material }) {
  const { center, width, depth, height, yaw } = HALL_TABLE;
  const carpet = useMemo(() => {
    const map = turkishCarpet();
    const top = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
    const side = (len: number, drop: number) => {
      const g = new THREE.PlaneGeometry(len, drop, 48, 6);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const t = (drop / 2 - y) / drop; // 0 at the edge, 1 at the hem
        p.setZ(i, Math.sin(x * 22 + Math.sin(x * 5)) * 0.018 * t + t * 0.02);
      }
      g.computeVertexNormals();
      return g;
    };
    return { top, long: side(width + 0.08, height - 0.02), short: side(depth + 0.08, height - 0.02) };
  }, [width, depth, height]);
  const leather = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5a2a1c', roughness: 0.6 }), []);
  const paper = useMemo(() => new THREE.MeshStandardMaterial({ color: '#efe6cf', roughness: 0.9 }), []);
  const lip = 0.04;
  const drop = HALL_TABLE.height - 0.02;
  return (
    <group>
      <group position={[center[0], 0, center[1]]} rotation-y={yaw}>
        {/* Table under the carpet: only the legs show below it. */}
        {[
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([sx, sz], i) => (
          <mesh key={i} position={[sx * (width / 2 - 0.08), (height - drop) / 2, sz * (depth / 2 - 0.08)]} material={oak} castShadow receiveShadow>
            <cylinderGeometry args={[0.035, 0.04, height - drop, 10]} />
          </mesh>
        ))}
        <mesh position={[0, 0.1, 0]} material={oak} castShadow receiveShadow>
          <boxGeometry args={[width - 0.2, 0.05, 0.05]} />
        </mesh>
        <mesh position={[0, height, 0]} material={carpet.top} castShadow receiveShadow>
          <boxGeometry args={[width + lip, 0.02, depth + lip]} />
        </mesh>
        <mesh geometry={carpet.long} material={carpet.top} position={[0, height - drop / 2, depth / 2 + lip / 2]} castShadow receiveShadow />
        <mesh geometry={carpet.long} material={carpet.top} position={[0, height - drop / 2, -depth / 2 - lip / 2]} rotation-y={Math.PI} castShadow receiveShadow />
        <mesh geometry={carpet.short} material={carpet.top} position={[width / 2 + lip / 2, height - drop / 2, 0]} rotation-y={Math.PI / 2} castShadow receiveShadow />
        <mesh geometry={carpet.short} material={carpet.top} position={[-width / 2 - lip / 2, height - drop / 2, 0]} rotation-y={-Math.PI / 2} castShadow receiveShadow />

        {/* A letter, opened and set down, and the candlestick. */}
        <mesh position={[0.18, height + 0.012, 0.12]} rotation={[-Math.PI / 2, 0, 0.4]} material={paper} receiveShadow castShadow>
          <planeGeometry args={[0.21, 0.29]} />
        </mesh>
        <mesh position={[0.05, height + 0.013, 0.2]} rotation={[-Math.PI / 2, 0, -0.2]} material={paper} receiveShadow castShadow>
          <planeGeometry args={[0.15, 0.1]} />
        </mesh>
        <Prop id="wooden_candlestick" position={[-0.4, height + 0.01, -0.12]} />
      </group>
      <SpanishChair position={[center[0] + 0.25, 0, center[1] + 0.95]} rotationY={2.7} oak={oak} leather={leather} brass={brass} />
    </group>
  );
}

/** A Spanish chair: square oak frame, leather seat and back with brass nails, brass knobs atop the posts. */
export function SpanishChair({ position, rotationY, oak, leather, brass }: { position: [number, number, number]; rotationY: number; oak: THREE.Material; leather: THREE.Material; brass: THREE.Material }) {
  const w = 0.5;
  const d = 0.45;
  const seat = 0.46;
  const back = 1.05;
  return (
    <group position={position} rotation-y={rotationY}>
      {[
        [-w / 2, -d / 2, back],
        [w / 2, -d / 2, back],
        [w / 2, d / 2, seat],
        [-w / 2, d / 2, seat],
      ].map(([x, z, h], i) => (
        <group key={i}>
          <mesh position={[x, h / 2, z]} material={oak} castShadow receiveShadow>
            <boxGeometry args={[0.045, h, 0.045]} />
          </mesh>
          {h > seat && (
            <mesh position={[x, h + 0.03, z]} material={brass} castShadow>
              <sphereGeometry args={[0.032, 16, 12]} />
            </mesh>
          )}
        </group>
      ))}
      {/* Stretchers. */}
      <mesh position={[0, 0.12, d / 2]} material={oak} castShadow>
        <boxGeometry args={[w, 0.06, 0.03]} />
      </mesh>
      <mesh position={[0, 0.12, -d / 2]} material={oak} castShadow>
        <boxGeometry args={[w, 0.04, 0.03]} />
      </mesh>
      {/* Leather seat and back. */}
      <mesh position={[0, seat, 0]} material={leather} castShadow receiveShadow>
        <boxGeometry args={[w + 0.02, 0.05, d + 0.02]} />
      </mesh>
      <mesh position={[0, (seat + back) / 2 + 0.12, -d / 2]} material={leather} castShadow receiveShadow>
        <boxGeometry args={[w - 0.03, 0.34, 0.02]} />
      </mesh>
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} position={[-w / 2 + 0.05 + (i * (w - 0.1)) / 8, (seat + back) / 2 + 0.28, -d / 2 + 0.012]} material={brass}>
          <sphereGeometry args={[0.008, 8, 6]} />
        </mesh>
      ))}
    </group>
  );
}

let carpetTex: THREE.CanvasTexture | null = null;
/** A Turkish carpet: deep red field, a row of blue and gold medallions, a dark border with a running pattern. */
function turkishCarpet(): THREE.CanvasTexture {
  if (carpetTex) return carpetTex;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d')!;
  // An Anatolian 'large-pattern Holbein' carpet: madder field, octagons in indigo with a gold knotted star.
  g.fillStyle = '#6e1c18';
  g.fillRect(0, 0, 1024, 512);
  g.fillStyle = '#22305a';
  g.fillRect(0, 0, 1024, 66);
  g.fillRect(0, 446, 1024, 66);
  // Border: a running 'kufic' meander in gold.
  g.strokeStyle = '#c69a3c';
  g.lineWidth = 7;
  for (const y0 of [12, 458]) {
    g.beginPath();
    for (let x = 0; x <= 1024; x += 40) {
      g.moveTo(x, y0);
      g.lineTo(x, y0 + 42);
      g.lineTo(x + 20, y0 + 42);
      g.lineTo(x + 20, y0 + 14);
    }
    g.stroke();
  }
  const oct = (cx: number, cy: number, r: number) => {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    g.closePath();
  };
  for (let k = 0; k < 3; k++) {
    const cx = 170 + k * 342;
    const cy = 256;
    g.fillStyle = '#d9b45a';
    oct(cx, cy, 124);
    g.fill();
    g.fillStyle = '#22305a';
    oct(cx, cy, 112);
    g.fill();
    // Knotted star: two crossed bands in gold, a red centre.
    g.fillStyle = '#d9b45a';
    g.fillRect(cx - 86, cy - 14, 172, 28);
    g.fillRect(cx - 14, cy - 86, 28, 172);
    g.save();
    g.translate(cx, cy);
    g.rotate(Math.PI / 4);
    g.fillRect(-70, -12, 140, 24);
    g.fillRect(-12, -70, 24, 140);
    g.restore();
    g.fillStyle = '#6e1c18';
    oct(cx, cy, 30);
    g.fill();
    g.fillStyle = '#3d6a5a';
    oct(cx, cy, 14);
    g.fill();
  }
  // Small secondary ornaments between the octagons.
  g.fillStyle = '#d9b45a';
  for (const cx of [341, 683]) {
    for (const cy of [150, 362]) {
      g.fillRect(cx - 16, cy - 4, 32, 8);
      g.fillRect(cx - 4, cy - 16, 8, 32);
    }
  }
  // Wool: fine noise so the colours are not flat.
  const img = g.getImageData(0, 0, 1024, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  carpetTex = new THREE.CanvasTexture(c);
  carpetTex.colorSpace = THREE.SRGBColorSpace;
  carpetTex.anisotropy = 8;
  return carpetTex;
}
