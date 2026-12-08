import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { pointOnWall, type Wall } from '../../lib/geometry';
import { useMuseum } from '../../state/store';
import { StarDome } from './StarDome';
import type { ThemeProps } from './types';
import { WaterMirror } from './WaterMirror';

/** Radius of the sky and of the water that mirrors it, metres (inside the camera's far plane). */
const SKY_RADIUS = 60;
/** The cut in the water south of the gate, sized to clear the passage and the lobby. */
const CUT_HALF_WIDTH = 11;
const CUT_DEPTH = 22;

/**
 * Gallery I, the night hall: no walls, no roof, nothing built. The visitor
 * stands on still black water under a sky that reaches the horizon all round
 * and is mirrored underfoot; the paintings float at the rim of the octagon,
 * each in its own light. The way back is a doorway drawn in light.
 */
export function NightTheme({ room }: ThemeProps) {
  const quality = useMuseum((s) => s.quality);
  const { def, placement } = room;

  // Water to near the horizon, with a cut where the passage and the lobby stand
  // (south of the gate), so it never shows through their floors. Through the cut
  // the visitor sees the sky's mirrored lower half, which reads as more water.
  const water = useMemo(() => {
    const r = SKY_RADIUS - 6;
    const shape = new THREE.Shape().absarc(0, 0, r, 0, Math.PI * 2, false);
    const gate = Math.max(...def.polygon.map(([, z]) => z)) + 0.05;
    // Shape space is (x, -z): the group below lays it flat with rotation-x −90°.
    shape.holes.push(
      new THREE.Path()
        .moveTo(-CUT_HALF_WIDTH, -gate)
        .lineTo(-CUT_HALF_WIDTH, -(gate + CUT_DEPTH))
        .lineTo(CUT_HALF_WIDTH, -(gate + CUT_DEPTH))
        .lineTo(CUT_HALF_WIDTH, -gate),
    );
    return new THREE.ShapeGeometry(shape, 96);
  }, [def.polygon]);
  useEffect(() => () => water.dispose(), [water]);
  const blackWater = useMemo(() => new THREE.MeshStandardMaterial({ color: '#02040a', roughness: 0.1, metalness: 0.9 }), []);
  useEffect(() => () => blackWater.dispose(), [blackWater]);

  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <StarDome radius={SKY_RADIUS} baseY={0} swirlPaintingId={def.swirlPaintingId} rimFade={false} spin={0.004} below />
      <group rotation-x={-Math.PI / 2}>
        {quality === 'high' ? <WaterMirror geometry={water} clarity={0.2} tint="#b9c3e2" ripple={0.06} /> : <mesh geometry={water} material={blackWater} />}
      </group>
      {def.doorways.map((door, i) => (
        <LightDoor key={i} wall={room.walls[door.wall]} offset={door.offset} width={door.width} height={door.height} />
      ))}
    </group>
  );
}

const veilVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
/** A faint warm veil, brightest low in the middle, fading out toward the edges: lamplight from the lobby beyond. */
const veilFragment = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float dx = abs(vUv.x - 0.5) * 2.0;
    float sx = exp(-dx * dx * 4.0) * smoothstep(1.0, 0.8, dx);
    float sy = smoothstep(1.0, 0.0, vUv.y) * smoothstep(0.0, 0.08, vUv.y);
    gl_FragColor = vec4(uColor * sx * sy, 1.0);
  }
`;

/**
 * The way back: no wall, only the outline of a doorway drawn in thin light,
 * filled with a faint warm veil. The veil faces the hall only, so from the
 * passage the visitor looks straight through it into the night.
 */
function LightDoor({ wall, offset, width, height }: { wall: Wall; offset: number; width: number; height: number }) {
  const materials = useMemo(
    () => ({
      line: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe2b8').multiplyScalar(1.4), toneMapped: false }),
      veil: new THREE.ShaderMaterial({
        vertexShader: veilVertex,
        fragmentShader: veilFragment,
        uniforms: { uColor: { value: new THREE.Color('#ffcf96').multiplyScalar(0.09) } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    }),
    [],
  );
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
  const [x, z] = pointOnWall(wall, offset, 0.01);
  const t = 0.018;
  return (
    <group position={[x, 0, z]} rotation-y={wall.facingAngle} userData={{ bake: 'skip' }}>
      <mesh position={[0, height / 2, 0]} material={materials.veil}>
        <planeGeometry args={[width, height]} />
      </mesh>
      <mesh position={[-width / 2, height / 2, 0]} material={materials.line}>
        <boxGeometry args={[t, height, t]} />
      </mesh>
      <mesh position={[width / 2, height / 2, 0]} material={materials.line}>
        <boxGeometry args={[t, height, t]} />
      </mesh>
      <mesh position={[0, height, 0]} material={materials.line}>
        <boxGeometry args={[width + t, t, t]} />
      </mesh>
    </group>
  );
}
