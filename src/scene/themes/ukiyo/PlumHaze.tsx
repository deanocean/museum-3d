import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { fresh } from '../../../lib/fresh';
import { COVERS_INK } from '../../post/Woodblock';
import { LOOK } from './look';

/**
 * The plum grove beyond the island's edges, as Hiroshige prints it behind the old tree: row on row
 * of low grey trees, straight shoots, small white flowers and red buds, with a little evening mist
 * among the trunks. The trees are drawn (scripts/ukiyo-art/draw_plum.py) and stood as cards, each turning to
 * face the eye; every row back is a little paler and sinks a little deeper. The mist
 * is one thin bank in the sky's own horizon colour behind the back row, kept faint enough to have no edge.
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

const cardVertex = /* glsl */ `
  varying vec2 vUv;
  varying float vY;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vY = w.y;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const cardFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uFar;
  uniform vec3 uHaze;
  uniform vec3 uSky;
  varying vec2 vUv;
  varying float vY;
  void main() {
    vec4 t = texture2D(uMap, vUv);
    // Fainter with distance, toward the sky's own colour: tinted toward the pale horizon, the outermost
    // twigs and trunks stood against the sunset and the sea with a white rim.
    vec3 behind = mix(uSky, uHaze, 0.2) * mix(0.7, 1.0, smoothstep(0.6, 2.4, vY));
    behind = mix(vec3(dot(behind, vec3(0.3, 0.55, 0.15))), behind, 0.45);
    vec3 tree = mix(t.rgb, behind, uFar * 0.66);
    if (t.a < 0.02) discard;
    gl_FragColor = vec4(tree, t.a);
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
  uniform float uHeight;
  varying vec2 vUv;
  varying vec3 vP;
  void main() {
    // Thin, and without an edge anywhere: it fades by its own height, along its length, and before it
    // reaches anything it could be seen to cut through.
    float ends = smoothstep(0.0, 0.25, vUv.x) * smoothstep(0.0, 0.25, 1.0 - vUv.x);
    float y = vP.y / uHeight;
    float a = 0.42 * exp(-3.0 * y * y) * (1.0 - smoothstep(0.75, 1.0, y)) * smoothstep(-0.1, 0.25, vP.y);
    gl_FragColor = vec4(uHaze, a * ends);
  }
`;

// Rows: (x0, z0, x1, z1, how far back 0..1), all inside the island's stone edge so the grass hides
// the sunk rows' feet. The west side, which faces the wave pier, has only the low rows, so from
// the pier one still sees the island's own trees above them. Keep clear of the teahouse.
const ROWS: readonly (readonly [number, number, number, number, number])[] = [
  [-13.8, -45.8, 8.8, -45.8, 0.62],
  [-13.5, -45.5, 8.6, -45.5, 0.38],
  [-13.2, -45.1, 8.4, -45.1, 0.12],
  [-13.3, -45.2, -13.3, -36.8, 0.5],
  [-12.9, -44.6, -12.9, -37.4, 0.3],
  [8.3, -45.4, 8.3, -36.6, 0.4],
  [7.9, -44.8, 7.9, -36.9, 0.2],
];

/** One thin bank of mist along the grove's north side, among its trunks. [x0, z0, x1, z1, height] */
const MIST: readonly [number, number, number, number, number] = [-15.5, -45.95, 11.0, -45.95, 2.2];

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
          uniforms: { uMap: { value: textures[v] }, uFar: { value: far }, uHaze: { value: LOOK.horizon }, uSky: { value: LOOK.mid } },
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
        if (x > 7.5 && far < 0.3 && z < -40.5) continue;
        // Only the north rows sink: from the bridge and the pier the side rows' feet are seen against the sea wall.
        const sunk = z0 === z1 ? far * 1.1 : 0;
        // The rows behind stand lower, their crowns filling in over the near row's.
        cards.push({ pos: [x, -sunk, z], scale: [k * flip, k, k], mat: mat(v, far) });
      }
    });
    const [x0, z0, x1, , h] = MIST;
    const mist = new THREE.ShaderMaterial({ vertexShader: bankVertex, fragmentShader: bankFragment, uniforms: { uHaze: { value: LOOK.horizon }, uHeight: { value: h }, uToLocal: toLocal }, ...soft });
    const bank = { geometry: new THREE.PlaneGeometry(x1 - x0, h + 0.2), position: [(x0 + x1) / 2, h / 2 - 0.1, z0] as [number, number, number] };
    return { textures, plane, materials, cards, mist, bank, toLocal };
  }, []);
  useEffect(
    () => () => {
      world.plane.dispose();
      world.mist.dispose();
      world.bank.geometry.dispose();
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
      <mesh geometry={world.bank.geometry} material={world.mist} position={world.bank.position} renderOrder={-1} />
      <group ref={group}>
        {world.cards.map((c, i) => (
          <mesh key={i} geometry={world.plane} material={c.mat} position={c.pos} scale={c.scale} />
        ))}
      </group>
    </group>
  );
}
