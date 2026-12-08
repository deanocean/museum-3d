import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { pointOnWall, type Wall } from '../../lib/geometry';
import { LightPillar } from './LightPillar';

/**
 * What holds each painting up in the night hall. Several designs, so they can
 * be compared side by side (`?support=<name>` with ?debug):
 *  - threads: two hair-fine threads of light falling from high in the sky
 *  - glass:   a slim panel of black glass standing in the water, edged with light
 *  - float:   nothing at all; only a pool of light on the water beneath
 *  - pillar:  a column of light rising from the water
 *  - beam:    a beam of light rising from a point in the water, widening up to the frame
 */
export type SupportStyle = 'threads' | 'glass' | 'float' | 'pillar' | 'beam';

export interface SupportSpot {
  wall: Wall;
  offset: number;
  /** Centre height, width and height of the framed work, metres. */
  centreY: number;
  width: number;
  height: number;
}

const DEFAULT: SupportStyle = 'float';
export function supportStyle(): SupportStyle {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('support') : null;
  return q === 'threads' || q === 'glass' || q === 'float' || q === 'pillar' || q === 'beam' ? q : DEFAULT;
}

export function PaintingSupports({ spots, style }: { spots: SupportSpot[]; style: SupportStyle }) {
  return (
    <group userData={{ bake: 'skip' }}>
      {spots.map((s, i) => {
        if (style === 'threads') return <Threads key={i} spot={s} />;
        if (style === 'glass') return <GlassPanel key={i} spot={s} />;
        const [x, z] = pointOnWall(s.wall, s.offset, -0.06);
        const height = s.centreY - s.height / 2 - 0.1;
        return (
          <LightPillar key={i} position={[x, z]} height={height} seed={i * 0.37} pillar={style !== 'float'} topRadius={style === 'beam' ? s.width * 0.42 : 0.06} />
        );
      })}
    </group>
  );
}

const threadVertex = /* glsl */ `
  varying float vH;
  void main() {
    vH = uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const threadFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vH;
  void main() {
    // Brightest where it holds the frame, vanishing up into the sky.
    float a = pow(clamp(1.0 - vH, 0.0, 1.0), 2.2) * smoothstep(0.0, 0.004, vH);
    gl_FragColor = vec4(uColor * a, 1.0);
  }
`;
const THREAD_LENGTH = 30;

function Threads({ spot }: { spot: SupportSpot }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: threadVertex,
        fragmentShader: threadFragment,
        uniforms: { uColor: { value: new THREE.Color('#ffe9cc').multiplyScalar(0.8) } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  const top = spot.centreY + spot.height / 2;
  return (
    <>
      {[-1, 1].map((side) => {
        const [x, z] = pointOnWall(spot.wall, spot.offset + side * spot.width * 0.32, -0.01);
        return (
          <mesh key={side} position={[x, top + THREAD_LENGTH / 2, z]} material={material}>
            <cylinderGeometry args={[0.005, 0.005, THREAD_LENGTH, 6, 1, true]} />
          </mesh>
        );
      })}
    </>
  );
}

function GlassPanel({ spot }: { spot: SupportSpot }) {
  const materials = useMemo(
    () => ({
      glass: new THREE.MeshStandardMaterial({ color: '#04060b', roughness: 0.06, metalness: 0.7 }),
      edge: new THREE.MeshBasicMaterial({ color: new THREE.Color('#bcd0ff').multiplyScalar(0.35), toneMapped: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
  const w = spot.width + 0.5;
  const h = spot.centreY + spot.height / 2 + 0.35;
  const t = 0.03;
  const [x, z] = pointOnWall(spot.wall, spot.offset, -t / 2 - 0.02);
  const e = 0.006;
  return (
    <group position={[x, 0, z]} rotation-y={spot.wall.facingAngle}>
      <mesh position-y={h / 2} material={materials.glass}>
        <boxGeometry args={[w, h, t]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[(side * w) / 2, h / 2, t / 2]} material={materials.edge}>
          <boxGeometry args={[e, h, e]} />
        </mesh>
      ))}
      <mesh position={[0, h, t / 2]} material={materials.edge}>
        <boxGeometry args={[w + e, e, e]} />
      </mesh>
    </group>
  );
}
