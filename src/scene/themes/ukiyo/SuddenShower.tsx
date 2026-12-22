import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BRIDGE_RISE, DECKS } from '../../../content/rooms/ukiyo';
import { LOOK } from './look';

/**
 * Station B's weather, after Hiroshige's *Sudden Shower over Shin-Ōhashi*: rain cut as long black
 * lines in two slants, one laid over the other. (The black cloud is the sky's, FarWorld.tsx; the
 * islands across the water are Islands.tsx; the bridge is modelled in Blender, scripts/blender/ukiyo.py.)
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

function fract(x: number) {
  return x - Math.floor(x);
}

export function SuddenShower() {
  return (
    <group userData={{ bake: 'skip' }}>
      <Splashes />
      <RainLines />
    </group>
  );
}
