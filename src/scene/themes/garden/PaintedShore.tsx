import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { GARDEN } from '../../../content/rooms/garden';
import { DAY, MIST } from './daylight';

/**
 * The far shore, painted rather than modelled: one band of trees all round
 * the pond, beyond the last modelled willows, as Monet would lay it in —
 * soft masses of blue-green and sunlit yellow-green, willow strands hinted
 * by vertical strokes, the crowns' outline broken and feathered into the
 * morning haze. A single draw stands in for the forty-odd trees it replaced.
 */
const vertex = /* glsl */ `
#include <fog_pars_vertex>
varying vec2 vUv;
varying vec3 vNormalW;
void main() {
  vUv = uv;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragment = /* glsl */ `
#include <fog_pars_fragment>
uniform vec3 uSunDir;
uniform vec3 uHaze;
uniform float uHeight;
uniform float uShow;
varying vec2 vUv;
varying vec3 vNormalW;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
// Periodic in x (period 'per' cells), so the band closes on itself without a seam.
float pnoise(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float x0 = mod(i.x, per), x1 = mod(i.x + 1.0, per);
  return mix(mix(hash(vec2(x0, i.y)), hash(vec2(x1, i.y)), u.x), mix(hash(vec2(x0, i.y + 1.0)), hash(vec2(x1, i.y + 1.0)), u.x), u.y);
}
float pfbm(vec2 p, float per) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * pnoise(p, per); p *= 2.0; per *= 2.0; a *= 0.5; }
  return s;
}
void main() {
  float u = vUv.x, y = vUv.y * uHeight; // around the ring (0..1), metres up
  // Crowns: broad domes and gaps, one tree every few metres, their tops 5–10 m up.
  float crowns = pfbm(vec2(u * 40.0, 0.5), 40.0);
  float bumps = pnoise(vec2(u * 160.0, 1.5), 160.0);
  float top = 4.5 + 5.5 * crowns + 1.2 * bumps;
  // Willow strands hanging from the crowns: vertical strokes, thin and irregular.
  float strands = pnoise(vec2(u * 900.0, y * 0.35), 900.0);
  // Feathered, not combed: a hard comb of strokes read as rain streaks or a broken image against the sky.
  float edge = top - y + (strands - 0.5) * 1.0;
  float alpha = smoothstep(-0.6, 2.6, edge) * uShow;
  if (alpha < 0.01) discard;

  // Colour: deep blue-green in the body, sunlit yellow-green on the crowns, each dab a little different.
  float dab = pnoise(vec2(u * 520.0, y * 1.4), 520.0);
  float mass = pfbm(vec2(u * 120.0, y * 0.4), 120.0);
  vec3 deep = vec3(0.10, 0.17, 0.15);
  vec3 mid = vec3(0.24, 0.34, 0.20);
  vec3 lit = vec3(0.58, 0.62, 0.32);
  float light = smoothstep(top - 4.0, top - 0.3, y) * 0.8 + 0.25 * (mass - 0.5);
  // The side of the band the sun falls on (its normal faces the pond, i.e. inward) is brighter.
  float sunSide = clamp(dot(-normalize(vNormalW), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))) * 0.5 + 0.5, 0.0, 1.0);
  light += (sunSide - 0.5) * 0.5;
  vec3 col = mix(deep, mid, smoothstep(0.1, 0.5, light + 0.3 * (dab - 0.5)));
  col = mix(col, lit, smoothstep(0.45, 0.95, light + 0.35 * (dab - 0.5)));
  // Touches of violet in the shade.
  col = mix(col, vec3(0.30, 0.26, 0.36), 0.35 * smoothstep(0.65, 0.9, dab) * (1.0 - light));
  // The band sits in the haze: always partly dissolved, more toward its feathered top.
  col = mix(col, uHaze, 0.25 + 0.25 * smoothstep(top - 3.0, top + 1.0, y));
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const HEIGHT = 13;

export function PaintedShore() {
  const mesh = useMemo(() => {
    // One closed band round both ponds, far behind the willows on their shores: no ends to catch
    // the eye where it would have broken off at the neck between the ponds.
    const west = GARDEN.pond.cx - GARDEN.pond.rx;
    const east = GARDEN.noon.pond.cx + GARDEN.noon.pond.rx;
    const cx = (west + east) / 2;
    const cz = (GARDEN.pond.cz + GARDEN.noon.pond.cz) / 2;
    const rx = ((east - west) / 2) * 1.25;
    const rz = Math.max(GARDEN.pond.rz, GARDEN.noon.pond.rz) * 1.65;
    const seg = 384;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const x = cx + Math.cos(a) * rx;
      const z = cz + Math.sin(a) * rz;
      pos.push(x, GARDEN.waterY - 0.4, z, x, GARDEN.waterY - 0.4 + HEIGHT, z);
      uv.push(i / seg, 0, i / seg, 1);
    }
    for (let i = 0; i < seg; i++) {
      const v = 2 * i;
      idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uSunDir: { value: DAY.sunDir },
        uHaze: { value: DAY.haze },
        uHeight: { value: HEIGHT },
        uShow: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    const m = new THREE.Mesh(g, material);
    m.frustumCulled = false;
    m.renderOrder = -5; // after the sky, before anything else see-through
    return m;
  }, []);
  useFrame(() => {
    // In the channel's mist it is not there; it comes up out of it as the mist lifts.
    const show = Math.min(1, MIST.clear * 5);
    (mesh.material as THREE.ShaderMaterial).uniforms.uShow.value = show;
    mesh.visible = show > 0.01;
  });
  return <primitive object={mesh} />;
}
