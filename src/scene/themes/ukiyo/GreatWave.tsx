import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { STATIONS } from '../../../content/rooms/ukiyo';
import { fresh } from '../../../lib/fresh';
import { EYE_LEVEL } from '../../../world/world';
import { SEA } from './FarWorld';

/**
 * The Great Wave at the wave pier: Hokusai's own wave, traced from the print and recut in flat
 * blocks (scripts/ukiyo-art/trace_wave.py), stood on the sea as painted cards one behind the other,
 * the way a stage sets its flats. From the pier (station W) the cards line up into the print:
 * each is placed so that it covers, from that eye, exactly the part of the picture it was cut
 * from, its foot on the sea at the depth where the print's sea line falls; the great wave stands
 * far back, the cream swell in front of it near. Walking away, the cards part and turn a little
 * after the eye, so they are never seen edge on.
 *
 * The print is read as a view 80° wide; its horizon (Fuji's foot) at y = 490 of 1000 across.
 * The left edge looks 53° west of north, which leaves the room's own Fuji (17° east) standing
 * clear to the right of the lip, over the trough.
 */

const DEG = THREE.MathUtils.DEG2RAD;
/** Print units (1000 across) to degrees of view. */
const PER_UNIT = 0.08 * DEG;
const HORIZON_Y = 490;
const LEFT_BEARING = -53 * DEG;
const EYE_ABOVE_SEA = EYE_LEVEL - SEA;

interface CardSpec {
  file: string;
  /** The part of the print the card was cut from (print units; the image covers exactly this). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Spray: drawn without depth, after the rest, so the ink pass rings no fleck of it. */
  spray?: boolean;
}

/** Back to front. trace_wave.py cuts these. */
/** Back to front. trace_wave.py cuts these (each carried on past the print's left edge, x0 < 0). */
const CARDS: CardSpec[] = [
  { file: 'textures/ukiyo/wave-main.png', x0: -300, y0: 40, x1: 610, y1: 572 },
  { file: 'textures/ukiyo/wave-spray.png', x0: -300, y0: 40, x1: 610, y1: 572, spray: true },
  { file: 'textures/ukiyo/wave-front.png', x0: -180, y0: 360, x1: 600, y1: 672 },
];

/** How far a card turns after the eye (share of the angle, and at most). */
const FOLLOW = 0.6;
const FOLLOW_MAX = 50 * DEG;

interface Placed {
  spec: CardSpec;
  /** Where the card stands (the foot of its middle) and which way it faces. */
  at: [number, number];
  yaw: number;
  geometry: THREE.BufferGeometry;
}

/**
 * A flat card square to the ray through its middle, divided so that, seen from the eye, the
 * picture keeps the print's even spread of angle across and up (a plain plane would stretch it
 * toward its ends, the card being nearly 75° wide).
 */
function place(spec: CardSpec, eye: readonly [number, number]): Placed {
  // Its foot is the print's sea line: as far off as the sea lies that far below the eye.
  const below = (spec.y1 - HORIZON_Y) * PER_UNIT;
  const dist = EYE_ABOVE_SEA / Math.tan(below);
  const above = (HORIZON_Y - spec.y0) * PER_UNIT;
  const half = ((spec.x1 - spec.x0) / 2) * PER_UNIT;
  const bearing = LEFT_BEARING + ((spec.x0 + spec.x1) / 2) * PER_UNIT;
  const at: [number, number] = [eye[0] + Math.sin(bearing) * dist, eye[1] - Math.cos(bearing) * dist];
  const NX = 48;
  const NY = 12;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= NY; j++) {
    const v = j / NY;
    const up = -below + (above + below) * v;
    for (let i = 0; i <= NX; i++) {
      const u = i / NX;
      const across = -half + 2 * half * u;
      // The foot a little under the sea, so no seam shows.
      pos.push(dist * Math.tan(across), EYE_LEVEL + dist * Math.tan(up) - (j === 0 ? 0.05 : 0), 0);
      uv.push(u, v);
    }
  }
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i;
      index.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return { spec, at, yaw: Math.atan2(eye[0] - at[0], eye[1] - at[1]), geometry };
}

function cardMaterial(map: THREE.Texture, spray = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: spray ? { SPRAY: '' } : {},
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      #include <fog_pars_fragment>
      void main() {
        vec4 t = texture2D(uMap, vUv);
        #ifdef SPRAY
          if (t.a < 0.04) discard;
          gl_FragColor = vec4(t.rgb, t.a);
        #else
          if (t.a < 0.5) discard;
          gl_FragColor = vec4(t.rgb, 1.0);
        #endif
        #include <fog_fragment>
      }`,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: map } }]),
    fog: true,
    side: THREE.DoubleSide,
    transparent: spray,
    depthWrite: !spray,
  });
}

export function GreatWave() {
  const station = STATIONS.find((s) => s.id === 'W')!.at;
  const { cards, textures, materials } = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const cards = CARDS.map((c) => place(c, station));
    const textures = CARDS.map((c) => {
      const t = loader.load(fresh(c.file));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    });
    return { cards, textures, materials: textures.map((t, i) => cardMaterial(t, CARDS[i].spray)) };
  }, [station]);
  useEffect(
    () => () => {
      cards.forEach((c) => c.geometry.dispose());
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
    [cards, textures, materials],
  );

  const group = useRef<THREE.Group>(null);
  const eye = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    g.worldToLocal(camera.getWorldPosition(eye));
    g.children.forEach((m, i) => {
      const c = cards[i];
      const toEye = Math.atan2(eye.x - c.at[0], eye.z - c.at[1]);
      let d = toEye - c.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      m.rotation.y = c.yaw + THREE.MathUtils.clamp(d * FOLLOW, -FOLLOW_MAX, FOLLOW_MAX);
    });
  });

  return (
    <group ref={group}>
      {cards.map((c, i) => (
        <mesh
          key={c.spec.file}
          geometry={c.geometry}
          material={materials[i]}
          position={[c.at[0], 0, c.at[1]]}
          rotation-y={c.yaw}
          renderOrder={c.spec.spray ? 10 : 0}
        />
      ))}
    </group>
  );
}
