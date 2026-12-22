import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SEA } from './FarWorld';
import { tube } from './Landing';
import { LOOK } from './look';
import { PRINT_LIGHT } from './printMaterial';

/**
 * Across the water from the great bridge: a handful of small islands, as in the prints of Matsushima.
 * Each is a block of pale rock cut off steeply at the waterline, a green back, and a few old pines
 * leaning out over the sea. Printed flat like everything else (two blocks and the key line); in the
 * shower they sink to ink-blue shadows, one behind another.
 */

interface Isle {
  /** Room-local place, radius along and across, the cliff's height and the green back's above it. */
  at: readonly [number, number];
  r: readonly [number, number];
  turn: number;
  cliff: number;
  back: number;
  /** Pines: place on the island (−1 … 1), height in metres, which way each leans (radians). */
  pines: readonly (readonly [number, number, number, number])[];
}

const ISLES: readonly Isle[] = [
  // The nearest, a little right of straight across from the bay.
  { at: [35, -15], r: [6.2, 3.4], turn: 1.35, cliff: 1.7, back: 1.3, pines: [[-0.62, 0.05, 3.2, 2.6], [-0.2, -0.1, 4.2, 0.3], [0.12, 0.2, 3.3, 2.9], [0.62, 0.0, 2.7, 0.2]] },
  // Its rock, broken off, with one tree.
  { at: [31, -23.5], r: [1.5, 1.2], turn: 0.4, cliff: 1.5, back: 0.3, pines: [[0.0, 0.0, 2.3, 1.2]] },
  // Farther out, the largest and highest.
  { at: [47, -31], r: [8.5, 4.5], turn: 1.0, cliff: 2.5, back: 2.4, pines: [[-0.66, 0.0, 3.2, 2.8], [-0.36, 0.1, 4.4, 0.6], [-0.05, 0.0, 4.0, 2.9], [0.3, 0.1, 4.6, 0.2], [0.68, 0.0, 3.0, 0.4]] },
  // (No farther north: Fuji stands 50 m from the eye, and its foot would cut an island off.)
  { at: [36, -38], r: [3.4, 2.2], turn: 0.5, cliff: 1.5, back: 0.9, pines: [[-0.3, 0.0, 3.0, 2.8], [0.35, 0.0, 2.5, 0.3]] },
  { at: [52, -5], r: [4.8, 3.0], turn: 1.6, cliff: 1.9, back: 1.3, pines: [[-0.4, 0.0, 3.3, 2.7], [0.1, 0.0, 3.8, 0.4], [0.5, 0.0, 2.7, 0.2]] },
  { at: [39, 9], r: [3.6, 2.2], turn: 2.1, cliff: 1.6, back: 0.8, pines: [[-0.3, 0.0, 2.8, 2.9], [0.3, 0.1, 3.2, 0.3]] },
  { at: [29.5, 2.5], r: [0.9, 0.7], turn: 0.2, cliff: 0.8, back: 0.15, pines: [] },
];

const ROCK = ['#c3b69c', '#83807f'] as const;
const GREEN = ['#4f8f6d', '#2f6550'] as const;
const NEEDLES = ['#2f6a4e', '#1d4a40'] as const;
const BARK = ['#5b4a3d', '#3a322f'] as const;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Gives a piece its two printed colours (lit and turned away) and whether the carver cuts fissures in it. */
function dyed(g: THREE.BufferGeometry, [lit, shade]: readonly [string, string], rock = 0) {
  const n = g.getAttribute('position').count;
  const a = new THREE.Color(lit);
  const b = new THREE.Color(shade);
  const la = new Float32Array(n * 4);
  const sa = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    la.set([a.r, a.g, a.b, rock], i * 4);
    sa.set([b.r, b.g, b.b], i * 3);
  }
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) {
    const m = out.getAttribute('position').count;
    const l2 = new Float32Array(m * 4);
    const s2 = new Float32Array(m * 3);
    for (let i = 0; i < m; i++) {
      l2.set(la.subarray(0, 4), i * 4);
      s2.set(sa.subarray(0, 3), i * 3);
    }
    out.setAttribute('aLit', new THREE.BufferAttribute(l2, 4));
    out.setAttribute('aShade', new THREE.BufferAttribute(s2, 3));
    g.dispose();
  } else {
    out.setAttribute('aLit', new THREE.BufferAttribute(la, 4));
    out.setAttribute('aShade', new THREE.BufferAttribute(sa, 3));
  }
  out.deleteAttribute('uv');
  return out;
}

/** The island's body, and the height of its back at a place on it. */
function body(isle: Isle, seed: number) {
  const r = rng(seed);
  const [p1, p2, p3, p4] = [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28];
  // The outline: a few bays and points; the cliff's top: higher at one end.
  const rim = (a: number) => 1 + 0.13 * Math.sin(2 * a + p1) + 0.09 * Math.sin(3 * a + p2) + 0.05 * Math.sin(7 * a + p3) + 0.03 * Math.sin(13 * a + p4);
  const top = (a: number) => isle.cliff * (0.8 + 0.22 * Math.sin(a + p2) + 0.1 * Math.sin(5 * a + p1) + 0.06 * Math.sin(11 * a + p3));
  const height = (k: number, a: number) => top(a) + (isle.back + isle.cliff - top(a)) * Math.pow(Math.cos((Math.min(k, 1) * Math.PI) / 2), 0.9);
  const N = 72;
  const ring = (k: number, y: (a: number) => number) =>
    Array.from({ length: N + 1 }, (_, i) => {
      const a = ((i % N) / N) * Math.PI * 2;
      const q = k * rim(a);
      return [Math.cos(a) * q * isle.r[0], y(a), Math.sin(a) * q * isle.r[1]] as const;
    });
  const skin = (rings: (readonly (readonly [number, number, number])[])[]) => {
    const pos = rings.flat(2) as number[];
    const idx: number[] = [];
    for (let j = 0; j < rings.length - 1; j++)
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i;
        const b = a + N + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  // The rock: undercut at the waterline, nearly upright, breaking back to the turf.
  const rock = skin([
    ring(0.93, () => -0.5),
    ring(0.94, () => 0.18),
    ring(1.03, (a) => 0.34 + 0.08 * Math.sin(9 * a + p1)),
    ring(0.99, (a) => top(a) * 0.62),
    ring(0.95, (a) => top(a)),
    ring(0.86, (a) => height(0.86, a) - 0.05),
  ]);
  // The green back, hanging a little over the rock's edge.
  const green = skin([
    ring(0.965, (a) => top(a) - 0.22 - 0.14 * Math.sin(8 * a + p4)),
    ring(0.98, (a) => top(a) + 0.05),
    ...[0.86, 0.68, 0.48, 0.26, 0.001].map((k) => ring(k, (a) => (k < 0.01 ? isle.back + isle.cliff : height(k, a)))),
  ]);
  return { rock, green, height: (x: number, z: number) => height(Math.hypot(x, z), Math.atan2(z, x)) };
}

/** A cushion of needles, radius 1: domed and lumpy above, nearly flat beneath. */
function cushion(seed: number) {
  const g = new THREE.SphereGeometry(1, 18, 9);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x);
    const lump = 1 + 0.1 * Math.sin(5 * a + seed) + 0.07 * Math.sin(8 * a + seed * 2.3);
    p.setXYZ(i, x * lump, y > 0 ? y * 0.5 * (1 + 0.16 * Math.sin(4 * x + seed) * Math.cos(5 * z)) : y * 0.14, z * lump);
  }
  g.computeVertexNormals();
  return g;
}

/** An old pine, `h` metres: a crooked trunk leaning toward +x, needles in flat tiers. */
function pine(h: number, seed: number) {
  const r = rng(seed);
  const lean = 0.24 + 0.2 * r();
  const at = (t: number): [number, number, number] => [h * lean * (t + 0.22 * Math.sin(t * 5.5)), h * t, h * 0.05 * Math.sin(t * 7 + seed)];
  const trunk = tube([[0, -0.4, 0], at(0.22), at(0.45), at(0.7), at(0.95)], 0.055 * h, 0.018 * h, 14);
  const pads: THREE.BufferGeometry[] = [];
  const limbs: THREE.BufferGeometry[] = [];
  // Tiers go out to alternate sides, wide below and narrow at the crown.
  const tiers = [[0.5, 1, 0.27], [0.62, -1, 0.3], [0.82, 1, 0.24], [0.98, 0, 0.27]] as const;
  for (const [t, side, size] of tiers) {
    const [x, y, z] = at(t * 0.95);
    const out = side * h * (0.16 + 0.1 * r());
    const depth = h * 0.16 * (r() - 0.5);
    const p: [number, number, number] = [x + out, y + 0.05 * h, z + depth];
    if (side) limbs.push(tube([[x, y - 0.05 * h, z], [x + out * 0.5, y, z + depth * 0.5], p], 0.02 * h, 0.01 * h, 6));
    const s = size * h * (0.9 + 0.2 * r());
    pads.push(cushion(seed + pads.length * 1.9).scale(s, s, s * 0.85).rotateY(r() * 6).translate(p[0], p[1], p[2]));
  }
  return [...[trunk, ...limbs].map((g) => dyed(g, BARK)), ...pads.map((g) => dyed(g, NEEDLES))];
}

const vertex = /* glsl */ `
  attribute vec4 aLit;
  attribute vec3 aShade;
  varying vec4 vLit;
  varying vec3 vShade;
  varying vec3 vN;
  varying vec3 vO;
  varying float vDist;
  void main() {
    vLit = aLit;
    vShade = aShade;
    vN = mat3(modelMatrix) * normal;
    vO = position;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vDist = length(w.xz - cameraPosition.xz);
    // From the far side of the walk they go down behind the horizon, before the world's edge cuts them.
    w.y -= 9.0 * smoothstep(60.0, 74.0, vDist);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const fragment = /* glsl */ `
  uniform vec3 uLight;
  uniform vec3 uHaze;
  uniform float uStorm;
  varying vec4 vLit;
  varying vec3 vShade;
  varying vec3 vN;
  varying vec3 vO;
  varying float vDist;
  float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
  }
  void main() {
    float lit = smoothstep(0.1, 0.16, dot(normalize(vN), uLight));
    vec3 col = mix(vShade, vLit.rgb, lit);
    if (vLit.a > 0.5) {
      // Fissures: a few brushed lines running down the cliff.
      vec2 q = vec2((vO.x + vO.z) * 1.1, vO.y * 0.45);
      float f = abs(vnoise(q) + 0.35 * vnoise(q * 2.3 + 5.0) - 0.66);
      float w = fwidth(f);
      col = mix(col, vShade * 0.45, (1.0 - smoothstep(0.012, 0.012 + 1.5 * w, f)) * (1.0 - smoothstep(0.05, 0.16, w)) * 0.8);
      // Wet and dark at the waterline.
      col *= mix(0.62, 1.0, smoothstep(-0.05, 0.05, vO.y - 0.26));
    }
    // In the shower: ink-blue shadow, the blocks only just told apart, each island paler than the one before.
    float value = dot(col, vec3(0.3, 0.5, 0.2));
    vec3 wet = mix(vec3(0.02, 0.043, 0.08), vec3(0.1, 0.155, 0.19), smoothstep(0.02, 0.45, value));
    col = mix(col, wet, uStorm);
    float far = smoothstep(20.0, 66.0, vDist);
    col = mix(col, uHaze, far * mix(0.34, 0.4, uStorm));
    // Its foot wiped into the haze on the water.
    col = mix(col, uHaze, 0.35 * (1.0 - smoothstep(0.0, 1.3, vO.y)) * far);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function Islands() {
  const { isles, material } = useMemo(() => {
    const isles = ISLES.map((isle, k) => {
      const b = body(isle, 31 + k * 17);
      const parts = [dyed(b.rock, ROCK, 1), dyed(b.green, GREEN)];
      isle.pines.forEach(([x, z, h, lean], i) => {
        const y = b.height(x, z);
        for (const g of pine(h, 101 + k * 13 + i * 7)) parts.push(g.rotateY(lean).translate(x * isle.r[0], y, z * isle.r[1]));
      });
      const geometry = mergeGeometries(parts)!;
      parts.forEach((g) => g.dispose());
      return { geometry, isle };
    });
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { uLight: PRINT_LIGHT, uHaze: { value: LOOK.horizon }, uStorm: LOOK.storm },
      side: THREE.DoubleSide,
      fog: false,
    });
    return { isles, material };
  }, []);
  useEffect(() => () => (isles.forEach((i) => i.geometry.dispose()), material.dispose()), [isles, material]);
  return (
    <group userData={{ bake: 'skip' }}>
      {isles.map(({ geometry, isle }, i) => (
        <mesh key={i} geometry={geometry} material={material} position={[isle.at[0], SEA, isle.at[1]]} rotation-y={isle.turn} />
      ))}
    </group>
  );
}
