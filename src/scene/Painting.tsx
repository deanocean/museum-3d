import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { FrameStyle } from '../content/types';
import { wrapText } from '../lib/proceduralTextures';
import type { PlacedPainting } from '../world/world';
import { usePaintingTexture } from './paintingTexture';

export interface SpotSettings {
  color: string;
  /** Candela; scaled up for featured works. */
  intensity: number;
  /** Metres out from the wall where the fixture hangs. */
  distance: number;
  /** Height of the fixture. */
  height: number;
  /** Draw the track-light head (off where there is no ceiling to hang it from). */
  fixture: boolean;
}

interface FrameSpec {
  /** Moulding width seen from the front, metres. */
  width: number;
  depth: number;
  material: () => THREE.MeshStandardMaterial;
  /** Thin gilded slip between moulding and canvas. */
  liner?: number;
}

const gold = () =>
  new THREE.MeshStandardMaterial({ color: '#c9a04e', metalness: 1, roughness: 0.32, envMapIntensity: 1.2 });

const FRAMES: Record<FrameStyle, FrameSpec> = {
  gilded: { width: 0.11, depth: 0.07, material: gold },
  darkWood: {
    width: 0.075,
    depth: 0.06,
    liner: 0.014,
    material: () => new THREE.MeshStandardMaterial({ color: '#2b1c12', metalness: 0, roughness: 0.42 }),
  },
  blackLacquer: {
    width: 0.05,
    depth: 0.05,
    material: () => new THREE.MeshStandardMaterial({ color: '#0d0d0f', metalness: 0.1, roughness: 0.18 }),
  },
};

/** Canvas surface sits this far in front of the wall. */
const CANVAS_OFFSET = 0.045;

interface PaintingProps {
  placed: PlacedPainting;
  spot: SpotSettings;
}

/**
 * One painting on a wall: canvas at true size, a moulded frame, a wall label
 * and a ceiling spotlight aimed at it.
 */
export function Painting({ placed, spot }: PaintingProps) {
  const { painting, widthM: w, heightM: h, frame, featured } = placed;
  const maxAnisotropy = useThree((s) => s.gl.capabilities.getMaxAnisotropy());
  const texture = usePaintingTexture(painting, maxAnisotropy);
  const spec = FRAMES[frame];
  const liner = spec.liner ?? 0;
  // Outer moulding starts where the liner ends; the liner sits just proud of the canvas.
  const frameGeometry = useMemo(
    () => buildFrameGeometry(w, h, liner + spec.width, spec.depth, liner + 0.002),
    [w, h, spec, liner],
  );
  const linerGeometry = useMemo(
    () => (liner ? buildFrameGeometry(w, h, liner + 0.002, CANVAS_OFFSET + 0.008, 0.002) : null),
    [w, h, liner],
  );
  const frameMaterial = useMemo(() => spec.material(), [spec]);
  const linerMaterial = useMemo(() => gold(), []);
  const label = useMemo(() => buildLabelTexture(placed), [placed]);

  // Light geometry, in the painting's local frame (+z out of the wall).
  const lightZ = spot.distance;
  const lightY = spot.height - placed.position[1];
  const reach = Math.max(w, h) / 2 + liner + spec.width + 0.55;
  const dist = Math.hypot(lightZ, lightY);
  const angle = Math.atan(reach / dist) * 1.08;
  const lightRef = useRef<THREE.SpotLight>(null);
  const targetRef = useRef<THREE.Object3D>(null);
  useLayoutEffect(() => {
    if (lightRef.current && targetRef.current) lightRef.current.target = targetRef.current;
  }, []);

  const labelX = w / 2 + liner + spec.width + 0.22;

  return (
    <group position={placed.position} rotation-y={placed.rotationY}>
      <mesh position-z={CANVAS_OFFSET} userData={{ paintingId: painting.id }}>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial map={texture} roughness={0.62} metalness={0} />
      </mesh>
      {/* Stretcher depth: dark sides so the canvas reads as an object, not a decal. */}
      <mesh position-z={(CANVAS_OFFSET - 0.004) / 2}>
        <boxGeometry args={[w, h, CANVAS_OFFSET - 0.004]} />
        <meshStandardMaterial color="#1a1410" roughness={0.9} />
      </mesh>
      <mesh geometry={frameGeometry} material={frameMaterial} castShadow receiveShadow />
      {linerGeometry && <mesh geometry={linerGeometry} material={linerMaterial} />}

      {/* Wall label, museum style: right of the work, a little below its centre. */}
      <mesh position={[labelX + 0.13, -Math.min(h / 2, 0.25), 0.006]}>
        <planeGeometry args={[0.26, 0.13]} />
        <meshStandardMaterial map={label} roughness={0.85} />
      </mesh>

      <object3D ref={targetRef} position={[0, 0, CANVAS_OFFSET]} />
      <spotLight
        ref={lightRef}
        position={[0, lightY, lightZ]}
        color={spot.color}
        intensity={spot.intensity * (featured ? 1.6 : 1)}
        angle={angle}
        penumbra={0.75}
        decay={2}
        distance={0}
        castShadow={featured}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
      />
      {spot.fixture && (
        <mesh position={[0, lightY + 0.08, lightZ]}>
          <cylinderGeometry args={[0.045, 0.06, 0.16, 20]} />
          <meshStandardMaterial color="#0c0c0c" roughness={0.4} metalness={0.6} />
        </mesh>
      )}
    </group>
  );
}

/**
 * A picture-frame ring with a stepped, bevelled profile, built as an extruded
 * rectangle with a rectangular hole. Its back sits on the wall (z = 0).
 */
function buildFrameGeometry(w: number, h: number, band: number, depth: number, gap = 0.002): THREE.BufferGeometry {
  const ox = w / 2 + band;
  const oy = h / 2 + band;
  const ix = w / 2 + gap;
  const iy = h / 2 + gap;
  const shape = new THREE.Shape();
  shape.moveTo(-ox, -oy);
  shape.lineTo(ox, -oy);
  shape.lineTo(ox, oy);
  shape.lineTo(-ox, oy);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-ix, -iy);
  hole.lineTo(-ix, iy);
  hole.lineTo(ix, iy);
  hole.lineTo(ix, -iy);
  hole.closePath();
  shape.holes.push(hole);
  const bevel = Math.min(band * 0.35, 0.02);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 4,
    curveSegments: 1,
  });
  geo.translate(0, 0, bevel);
  return geo;
}

function buildLabelTexture(placed: PlacedPainting): THREE.Texture {
  const { painting } = placed;
  const W = 1024;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f3efe6';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#1d1a16';
  ctx.textBaseline = 'top';
  const pad = 64;
  ctx.font = '600 64px "Noto Serif TC", "Songti TC", "PMingLiU", serif';
  const titleLines = wrapText(ctx, painting.title.zh, W - pad * 2).slice(0, 2);
  titleLines.forEach((line, i) => ctx.fillText(line, pad, pad + i * 78));
  let y = pad + titleLines.length * 78 + 18;
  ctx.font = 'italic 34px Georgia, "Times New Roman", serif';
  ctx.fillStyle = '#5a534a';
  ctx.fillText(wrapText(ctx, painting.title.en, W - pad * 2)[0], pad, y);
  y += 64;
  ctx.font = '40px "Noto Sans TC", "PingFang TC", sans-serif';
  ctx.fillStyle = '#1d1a16';
  ctx.fillText(`${painting.artist.zh}　${painting.year}`, pad, y);
  y += 56;
  ctx.font = '32px "Noto Sans TC", "PingFang TC", sans-serif';
  ctx.fillStyle = '#5a534a';
  ctx.fillText(wrapText(ctx, painting.collection.zh, W - pad * 2)[0], pad, y);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
