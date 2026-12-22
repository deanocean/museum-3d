import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BRIDGE_RISE, DECKS } from '../../../content/rooms/ukiyo';
import { SEA } from './FarWorld';
import { LOOK } from './look';

/**
 * Station B's weather and its far side, after Hiroshige's *Sudden Shower over Shin-Ōhashi*: rain cut
 * as long black lines in two slants, one laid over the other; and across the river the bank of Atake,
 * trees and storehouses in one ink-blue shadow, three pale gables showing. (The black cloud is the
 * sky's, FarWorld.tsx; the bridge itself is modelled in Blender, scripts/blender/ukiyo.py.)
 */

// ---------------------------------------------------------------------------
// Rain: lines round the eye, falling; more of them the nearer one is to the bridge.

const LINES = 1500;
/** The box of rain carried along with the eye: across, up, deep (metres). */
const BOX: readonly [number, number, number] = [26, 13, 26];

const rainVertex = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uTime;
  uniform float uStorm;
  uniform vec3 uEye;
  uniform vec3 uRight;
  uniform float uPixel;
  varying float vAlpha;
  varying float vAcross;
  void main() {
    vec3 box = vec3(${BOX.map((n) => n.toFixed(1)).join(', ')});
    // Two blocks of rain: one nearly upright, one on more of a slant.
    float second = step(0.55, aSeed.w);
    float lean = mix(0.07, 0.2, second);
    float len = mix(2.2, 4.6, fract(aSeed.w * 7.3)) * mix(1.0, 0.8, second);
    float speed = mix(11.0, 13.5, fract(aSeed.w * 3.1));
    // It falls on twos, like drawings turned over by hand, not in a smooth blur.
    float t = floor(uTime * 16.0) / 16.0;
    vec3 base = aSeed.xyz * box;
    base.y -= t * speed;
    vec3 o = uEye - box * vec3(0.5, 0.42, 0.5);
    vec3 at = mod(base - o, box) + o;
    // The slant is laid on the sheet: always the same way across the view, whichever way one turns.
    vec3 dir = normalize(vec3(uRight.x * lean, 1.0, uRight.z * lean));
    vec3 p = at + dir * (position.y - 0.5) * len;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    vec4 a = viewMatrix * vec4(at - dir, 1.0);
    vec4 b = viewMatrix * vec4(at + dir, 1.0);
    vec2 along = normalize(b.xy / max(-b.z, 0.1) - a.xy / max(-a.z, 0.1) + vec2(0.0, 1e-5));
    float depth = max(-mv.z, 0.1);
    // A carved line keeps nearly the same width near and far: about 1.3 pixels, a little more close by.
    float width = max(depth * uPixel * 1.3, 0.0035);
    mv.xy += vec2(along.y, -along.x) * position.x * width;
    gl_Position = projectionMatrix * mv;
    float shown = step(fract(aSeed.w * 13.7), uStorm * 1.02 - 0.02);
    vAlpha = shown * smoothstep(1.6, 3.2, depth) * (1.0 - smoothstep(11.0, 13.0, depth)) * mix(0.8, 0.6, second);
    vAcross = position.x;
  }
`;
const rainFragment = /* glsl */ `
  uniform vec3 uInk;
  varying float vAlpha;
  varying float vAcross;
  void main() {
    if (vAlpha < 0.01) discard;
    gl_FragColor = vec4(uInk, vAlpha * (1.0 - smoothstep(0.3, 0.5, abs(vAcross)) * 0.5));
  }
`;

function RainLines() {
  const { geometry, material } = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const seed = new Float32Array(LINES * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = fract(Math.sin((i + 1) * 12.9898) * 43758.5453);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = LINES;
    const m = new THREE.ShaderMaterial({
      vertexShader: rainVertex,
      fragmentShader: rainFragment,
      uniforms: {
        uTime: { value: 0 },
        uStorm: LOOK.storm,
        uEye: { value: new THREE.Vector3() },
        uRight: { value: new THREE.Vector3() },
        uPixel: { value: 0.001 },
        uInk: { value: new THREE.Color('#141a24') },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    return { geometry: g, material: m };
  }, []);
  useEffect(() => () => (geometry.dispose(), material.dispose()), [geometry, material]);
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(({ camera, size }, dt) => {
    const u = material.uniforms;
    u.uTime.value = (u.uTime.value + dt) % 600;
    u.uEye.value.copy(camera.position);
    u.uRight.value.setFromMatrixColumn(camera.matrixWorld, 0);
    u.uPixel.value = (2 * Math.tan((((camera as THREE.PerspectiveCamera).fov ?? 60) * Math.PI) / 360)) / size.height;
    if (mesh.current) mesh.current.visible = LOOK.storm.value > 0.02;
  });
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={30} />;
}

// ---------------------------------------------------------------------------
// Splashes on the bridge's boards: small crowns, there and gone.

const SPLASHES = 260;
const splashVertex = /* glsl */ `
  attribute vec3 aSeed;
  uniform float uTime;
  uniform float uStorm;
  varying vec2 vQ;
  varying float vLife;
  float h1(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
  void main() {
    float beat = uTime * 2.6 + aSeed.z * 9.0;
    float n = floor(beat);
    vLife = fract(beat);
    float a = h1(n * 1.7 + aSeed.x * 311.0);
    float b = h1(n * 2.3 + aSeed.y * 173.0);
    // Over the bridge and its bay.
    float bay = step(0.86, aSeed.z);
    vec2 at = bay > 0.5
      ? vec2(mix(${(DECKS.bridgeBay[0] + 0.1).toFixed(2)}, ${(DECKS.bridgeBay[2] - 0.2).toFixed(2)}, a), mix(${(DECKS.bridgeBay[1] + 0.2).toFixed(2)}, ${(DECKS.bridgeBay[3] - 0.2).toFixed(2)}, b))
      : vec2(mix(${(DECKS.bridge[0] + 0.2).toFixed(2)}, ${(DECKS.bridge[2] - 0.2).toFixed(2)}, a), mix(${DECKS.bridge[1].toFixed(1)}, ${DECKS.bridge[3].toFixed(1)}, b));
    float u = (2.0 * at.y - ${(DECKS.bridge[1] + DECKS.bridge[3]).toFixed(1)}) / ${(DECKS.bridge[3] - DECKS.bridge[1]).toFixed(1)};
    float y = ${(BRIDGE_RISE / 2).toFixed(3)} * (1.0 + cos(3.14159 * u));
    vQ = position.xy * 2.0;
    float r = 0.025 + 0.075 * vLife;
    vec4 mv = modelViewMatrix * vec4(at.x + position.x * r * 2.0, y + 0.012, at.y + position.y * r * 2.0, 1.0);
    gl_Position = projectionMatrix * mv;
    if (fract(aSeed.x * 5.7) > uStorm) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
const splashFragment = /* glsl */ `
  varying vec2 vQ;
  varying float vLife;
  void main() {
    float d = length(vQ);
    float ring = smoothstep(0.62, 0.72, d) * (1.0 - smoothstep(0.92, 1.0, d));
    float a = ring * (1.0 - vLife);
    if (a < 0.05) discard;
    gl_FragColor = vec4(0.2, 0.17, 0.14, a * 0.75);
  }
`;

function Splashes() {
  const { geometry, material } = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const seed = new Float32Array(SPLASHES * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = fract(Math.sin((i + 7) * 78.233) * 12543.853);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 3));
    g.instanceCount = SPLASHES;
    const m = new THREE.ShaderMaterial({
      vertexShader: splashVertex,
      fragmentShader: splashFragment,
      uniforms: { uTime: { value: 0 }, uStorm: LOOK.storm },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    return { geometry: g, material: m };
  }, []);
  useEffect(() => () => (geometry.dispose(), material.dispose()), [geometry, material]);
  const mesh = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    material.uniforms.uTime.value = (material.uniforms.uTime.value + dt) % 600;
    if (mesh.current) mesh.current.visible = LOOK.storm.value > 0.02;
  });
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={20} />;
}

// ---------------------------------------------------------------------------
// The bank of Atake: two layers of shadow standing along the far side of the river.

/** The water's edge, room-local, from the north round to where it comes nearest in the south-east. */
const BANK: readonly (readonly [number, number])[] = [
  [50, -66],
  [47, -44],
  [42, -24],
  [36, -6],
  [33, 10],
  [35, 26],
];

const bankVertex = /* glsl */ `
  varying vec2 vP;
  varying float vDist;
  void main() {
    vP = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const bankFragment = /* glsl */ `
  uniform vec3 uHaze;
  uniform float uStorm;
  uniform float uLayer;   // 0 the near trees, 1 the ones behind
  uniform float uLength;
  varying vec2 vP;        // metres along the bank, metres above the water
  varying float vDist;
  float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
  }
  // Tops of a row of round-headed trees: the highest of the crowns standing near s.
  float crowns(float s, float per, float lo, float hi, float seed) {
    float best = 0.0;
    float c = floor(s / per);
    for (int k = -1; k <= 1; k++) {
      float i = c + float(k);
      float at = (i + 0.5 + 0.5 * (hash11(i * 3.1 + seed) - 0.5)) * per;
      float r = per * (0.6 + 0.45 * hash11(i * 5.7 + seed));
      float hgt = mix(lo, hi, hash11(i * 7.9 + seed));
      float d = (s - at) / r;
      if (abs(d) < 1.0) best = max(best, hgt * (0.55 + 0.45 * sqrt(1.0 - d * d)));
    }
    return best;
  }
  void main() {
    float s = vP.x, y = vP.y;
    float ends = smoothstep(0.0, 14.0, s) * (1.0 - smoothstep(uLength - 14.0, uLength, s));
    float leafy = (vnoise(vec2(s * 2.6, y * 2.6)) - 0.5) * 0.35;
    float hill = 0.65 + 0.6 * vnoise(vec2(s * 0.055 + uLayer * 9.0, 2.0));
    float top = uLayer < 0.5
      ? max(crowns(s, 6.5, 2.4, 5.0, 3.0), crowns(s + 2.0, 3.4, 1.8, 3.4, 8.0)) * hill
      : max(crowns(s, 11.0, 4.5, 7.4, 21.0), 3.8) * hill;
    // Storehouses by the water, their gables catching what light there is.
    float roof = 0.0, wall = 0.0;
    if (uLayer < 0.5) {
      float per = 11.5;
      float i = floor(s / per);
      float at = (i + 0.5 + 0.35 * (hash11(i * 2.3 + 1.0) - 0.5)) * per;
      float has = step(0.5, hash11(i * 4.7 + 2.0));
      float d = abs(s - at);
      // Broad and low, a small raised ridge over a wide skirt, printed as one pale shape.
      float big = 0.45 + 0.75 * hash11(i * 9.1);
      float upper = mix(2.05, 1.5, d / (1.1 * big));
      float skirt = mix(1.56, 1.1, d / (2.5 * big));
      roof = has * max(step(d, 1.1 * big) * step(y, upper) * step(1.5, y), step(d, 2.5 * big) * step(y, skirt) * step(max(1.1, skirt - 0.42), y));
      wall = has * step(d, 2.0 * big) * step(y, 1.5);
      // A low roofline running on either side.
      float low = has * step(d, 4.4 * big) * step(y, 1.05);
      wall = max(wall, low);
    }
    if (y > (top + leafy) * ends && wall < 0.5 && roof < 0.5) discard;
    if (ends < 0.5 && (wall > 0.5 || roof > 0.5) && y > top * ends) discard;

    vec3 ink = uLayer < 0.5 ? vec3(0.022, 0.045, 0.085) : vec3(0.05, 0.09, 0.145);
    // The carver's leaves: short level dabs, a shade lighter, in the body of the trees.
    vec2 g = vec2(s / 0.3, y / 0.17);
    g.x += 0.7 * hash11(floor(g.y));
    g.y += 0.5 * hash11(floor(g.x) * 1.3);
    float r1 = hash12(floor(g));
    float clump = smoothstep(0.35, 0.6, vnoise(vec2(s * 0.9, y * 1.4)));
    float dab = step(0.45, r1) * step(abs(fract(g.y) - 0.5), 0.1 + 0.2 * r1) * step(abs(fract(g.x) - 0.5), 0.15 + 0.3 * r1) * clump;
    float aa = 1.0 - smoothstep(0.35, 0.9, fwidth(g.y));
    ink = mix(ink, ink * 1.9 + 0.006, dab * aa * 0.6);
    ink = mix(ink, vec3(0.02, 0.041, 0.078), wall);
    ink = mix(ink, vec3(0.2, 0.23, 0.24) * (0.7 + 0.6 * hash11(floor(s / 11.5) * 6.1)), roof);
    // Wiped paler where it meets the water.
    ink = mix(ink, uHaze * 0.55, (1.0 - smoothstep(0.0, 0.5, y)) * 0.25 * (1.0 - roof));
    // Under the other stations' skies it is only a low shore in the haze.
    float clear_ = 0.94 - 0.16 * uLayer;
    // There: blue-green hills, wiped away downward into mist lying on the water.
    float ridge = smoothstep(0.15, 1.0, y / max(top * ends, 0.6));
    clear_ = mix(ridge * (0.62 - 0.2 * uLayer), clear_, uStorm);
    clear_ *= 1.0 - smoothstep(58.0, 72.0, vDist);
    vec3 calm = vec3(0.1, 0.23, 0.3);
    gl_FragColor = vec4(mix(uHaze, mix(calm, ink, uStorm), clear_), 1.0);
  }
`;

function Atake() {
  const layers = useMemo(
    () =>
      [1, 0].map((layer) => {
        const back = layer * 5;
        const curve = new THREE.CatmullRomCurve3(BANK.map(([x, z]) => new THREE.Vector3(x + back, 0, z)));
        const length = curve.getLength();
        const n = 80;
        const top = 10;
        const pos: number[] = [];
        const uv: number[] = [];
        const idx: number[] = [];
        for (let i = 0; i <= n; i++) {
          const p = curve.getPointAt(i / n);
          pos.push(p.x, SEA - 0.05, p.z, p.x, SEA + top, p.z);
          uv.push((i / n) * length, 0, (i / n) * length, top);
          if (i < n) idx.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geometry.setIndex(idx);
        const material = new THREE.ShaderMaterial({
          vertexShader: bankVertex,
          fragmentShader: bankFragment,
          uniforms: { uHaze: { value: LOOK.horizon }, uStorm: LOOK.storm, uLayer: { value: layer }, uLength: { value: length } },
          side: THREE.DoubleSide,
          fog: false,
        });
        return { geometry, material };
      }),
    [],
  );
  useEffect(() => () => layers.forEach((l) => (l.geometry.dispose(), l.material.dispose())), [layers]);
  return (
    <group>
      {layers.map((l, i) => (
        <mesh key={i} geometry={l.geometry} material={l.material} frustumCulled={false} />
      ))}
    </group>
  );
}

function fract(x: number) {
  return x - Math.floor(x);
}

export function SuddenShower() {
  return (
    <group userData={{ bake: 'skip' }}>
      <Atake />
      <Splashes />
      <RainLines />
    </group>
  );
}
