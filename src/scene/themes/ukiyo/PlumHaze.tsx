import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { fresh } from '../../../lib/fresh';
import { COVERS_INK } from '../../post/Woodblock';
import { LOOK } from './look';

/**
 * The plum grove beyond the island's edges, as Hiroshige prints it behind the old tree: row on row
 * of low grey trees, straight shoots, small white flowers and red buds, standing in pale evening
 * mist. The trees are drawn (scripts/ukiyo-art/draw_plum.py) and stood as cards, each turning to
 * face the eye; every row back is a little paler and sinks a little deeper. The mist is laid by the page, in
 * the sky's own horizon colour, so the grove's foot runs into the sky and into Fuji's misted foot
 * behind it: the garden at the foot of the mountain, and no sea showing between the trunks.
 */

const PICTURES = ['textures/ukiyo/grove-1.png', 'textures/ukiyo/grove-2.png', 'textures/ukiyo/grove-3.png'];
const ASPECT = 1152 / 1024;
const CARD_H = 3.9;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Where mist may lie: a band over the island's edges (room-local plan), thinning out over the lawn on
 * one side and before the open water on the other, and never down the sea wall.
 */
const ashore = /* glsl */ `
  float ashore(vec3 p) {
    float sea = smoothstep(-14.5, -13.4, p.x) * (1.0 - smoothstep(8.6, 9.6, p.x)) * (1.0 - smoothstep(-39.5, -36.0, p.z));
    float lawn = max(max(1.0 - smoothstep(-13.4, -12.2, p.x), smoothstep(7.2, 8.4, p.x)), 1.0 - smoothstep(-44.8, -43.9, p.z));
    return sea * lawn * smoothstep(-0.25, 0.1, p.y);
  }
`;

const cardVertex = /* glsl */ `
  uniform mat4 uToLocal;
  varying vec3 vP;
  varying vec2 vUv;
  varying float vSeed;
  varying float vY;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vY = w.y;
    vP = (uToLocal * w).xyz;
    vSeed = modelMatrix[3].x * 1.7 + modelMatrix[3].z * 2.3;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const cardFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uFar;
  uniform float uMist;    // how high this row stands in the mist, metres
  uniform vec3 uHaze;
  varying vec2 vUv;
  varying float vSeed;
  varying float vY;
  varying vec3 vP;
  ${ashore}
  void main() {
    vec4 t = texture2D(uMap, vUv);
    vec3 tree = mix(t.rgb, uHaze, uFar);
    // The mist over its foot: level, its upper edge wandering, wiped out toward the card's sides.
    float edge = uMist * (0.75 + 0.25 * sin(vUv.x * 7.0 + vSeed) + 0.12 * sin(vUv.x * 17.0 + vSeed * 2.0));
    float sides = smoothstep(0.0, 0.22, min(vUv.x, 1.0 - vUv.x));
    float mist = (1.0 - smoothstep(edge * 0.35, edge, vY)) * sides * 0.85 * ashore(vP);
    float a = max(t.a, mist);
    if (a < 0.02) discard;
    gl_FragColor = vec4(mix(tree, uHaze, mist * mix(0.75, 1.0, 1.0 - t.a)), a);
  }
`;

const bankVertex = /* glsl */ `
  uniform mat4 uToLocal;
  varying vec2 vUv;
  varying vec3 vP;
  void main() {
    vUv = uv;
    vP = (uToLocal * modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const bankFragment = /* glsl */ `
  uniform vec3 uHaze;
  varying vec2 vUv;
  varying vec3 vP;
  void main() {
    float x = vUv.x;
    // A long tongue of mist (suyari-gasumi): it thins to a low point at either end, clear of the sea wall.
    float taper = smoothstep(0.0, 0.4, min(x, 1.0 - x));
    float top = (0.72 + 0.14 * sin(x * 9.0) + 0.08 * sin(x * 23.0 + 1.0)) * (0.3 + 0.7 * taper);
    float a = (1.0 - smoothstep(top * 0.45, top, vUv.y)) * smoothstep(0.0, 0.3, min(x, 1.0 - x)) * smoothstep(-0.3, 0.15, vP.y);
    if (a < 0.02) discard;
    gl_FragColor = vec4(uHaze, a);
  }
`;

// Rows: (x0, z0, x1, z1, how far back 0..1), all inside the island's stone edge so the grass hides
// the sunk rows' feet. The west side, which faces the wave pier, has only the low rows, so from
// the pier one still sees the island's own trees above them. Keep clear of the teahouse.
const ROWS: readonly (readonly [number, number, number, number, number])[] = [
  [-13.8, -45.8, 8.8, -45.8, 0.62],
  [-13.5, -45.5, 8.6, -45.5, 0.38],
  [-13.2, -45.1, 8.4, -45.1, 0.12],
  [-13.8, -45.2, -13.8, -36.4, 0.62],
  [-13.4, -44.6, -13.4, -37.2, 0.38],
  [8.8, -45.6, 8.8, -36.0, 0.62],
  [8.5, -45.0, 8.5, -36.4, 0.38],
  [8.2, -44.4, 8.2, -37.0, 0.12],
];

/** Mist standing just outside the island's edge, behind every row: it hides the sea beyond. [x0, z0, x1, z1, height] */
const MIST_BANKS: readonly (readonly [number, number, number, number, number])[] = [
  [-17.5, -46.4, 13.0, -46.4, 3.4],
  [-14.4, -47.4, -14.4, -34.8, 1.7],
  [9.4, -47.4, 9.4, -34.2, 2.6],
];

export function PlumHaze() {
  const world = useMemo(() => {
    const toLocal = { value: new THREE.Matrix4() };
    const loader = new THREE.TextureLoader();
    const textures = PICTURES.map((p) => {
      const t = loader.load(fresh(p));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    });
    const plane = new THREE.PlaneGeometry(CARD_H * ASPECT, CARD_H).translate(0, CARD_H / 2 - 0.05, 0);
    const materials = new Map<string, THREE.ShaderMaterial>();
    // No depth from either: the ink pass would ring every twig again (they are drawn with their ink), and
    // the mist has no edge. Drawn after the solid things, back to front.
    const soft = { ...COVERS_INK, depthWrite: false, side: THREE.DoubleSide, fog: false } as const;
    const mat = (v: number, far: number) => {
      const key = `${v}:${far}`;
      let m = materials.get(key);
      if (!m) {
        m = new THREE.ShaderMaterial({
          vertexShader: cardVertex,
          fragmentShader: cardFragment,
          uniforms: { uMap: { value: textures[v] }, uFar: { value: far }, uMist: { value: 0.7 + 1.5 * far }, uHaze: { value: LOOK.horizon }, uToLocal: toLocal },
          ...soft,
        });
        materials.set(key, m);
      }
      return m;
    };
    const r = rng(4242);
    const cards: { pos: [number, number, number]; scale: [number, number, number]; mat: THREE.ShaderMaterial }[] = [];
    ROWS.forEach(([x0, z0, x1, z1, far], ri) => {
      const L = Math.hypot(x1 - x0, z1 - z0);
      const step = CARD_H * 0.6;
      for (let s = (ri % 3) * step * 0.33; s <= L; s += step * (0.8 + 0.4 * r())) {
        const x = x0 + ((x1 - x0) * s) / L;
        const z = z0 + ((z1 - z0) * s) / L;
        const k = (0.8 + 0.35 * r()) * (1 + far * 0.25);
        const v = Math.floor(r() * PICTURES.length);
        // Mirrored at random, so the three pictures do not repeat in step.
        const flip = r() < 0.5 ? -1 : 1;
        // Clear of the teahouse in the north-east corner: nothing in front of its back wall.
        if (z < -44.8 && x > 2.5 && x < 8.5 && far < 0.5) continue;
        if (x > 8 && far < 0.3 && z < -40.5) continue;
        // The rows behind stand lower, their crowns filling in over the near row's.
        cards.push({ pos: [x, -far * 1.1, z], scale: [k * flip, k, k], mat: mat(v, far) });
      }
    });
    const mist = new THREE.ShaderMaterial({ vertexShader: bankVertex, fragmentShader: bankFragment, uniforms: { uHaze: { value: LOOK.horizon }, uToLocal: toLocal }, ...soft });
    const banks = MIST_BANKS.map(([x0, z0, x1, z1, h]) => {
      const L = Math.hypot(x1 - x0, z1 - z0);
      return {
        geometry: new THREE.PlaneGeometry(L, h + 0.6),
        position: [(x0 + x1) / 2, h / 2 - 0.3, (z0 + z1) / 2] as [number, number, number],
        yaw: Math.atan2(-(z1 - z0), x1 - x0),
      };
    });
    return { textures, plane, materials, cards, mist, banks, toLocal };
  }, []);
  useEffect(
    () => () => {
      world.plane.dispose();
      world.mist.dispose();
      world.banks.forEach((b) => b.geometry.dispose());
      world.textures.forEach((t) => t.dispose());
      world.materials.forEach((m) => m.dispose());
    },
    [world],
  );
  // Each card turns about its trunk to face the eye, so from the pier or the lagoon outside the
  // grove it never shows as a thin sheet edge-on.
  const group = useRef<THREE.Group>(null);
  const eye = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    if (g.parent?.parent) world.toLocal.value.copy(g.parent.parent.matrixWorld).invert();
    g.worldToLocal(camera.getWorldPosition(eye));
    for (const m of g.children) m.rotation.y = Math.atan2(eye.x - m.position.x, eye.z - m.position.z);
  });
  return (
    <group userData={{ bake: 'skip' }}>
      {world.banks.map((b, i) => (
        <mesh key={i} geometry={b.geometry} material={world.mist} position={b.position} rotation-y={b.yaw} renderOrder={-1} />
      ))}
      <group ref={group}>
        {world.cards.map((c, i) => (
          <mesh key={i} geometry={world.plane} material={c.mat} position={c.pos} scale={c.scale} />
        ))}
      </group>
    </group>
  );
}
