import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { fresh } from '../../../lib/fresh';
import { COVERS_INK } from '../../post/Woodblock';

/**
 * The island's plum flowers, each one drawn: paper-white petals inside an ink line, green-gold stamens,
 * a red calyx, and shut red buds between (scripts/ukiyo-art/draw_plum.py). Where they stand on
 * the branches comes from the model (scripts/blender/ukiyo.py → blossom.json); here each is a small
 * card turned flat to the eye, as every flower in the print lies flat on the sheet.
 */

const vertex = /* glsl */ `
  attribute vec4 aAt;     // place, size
  attribute float aKind;
  varying vec2 vUv;
  varying float vDepth;
  float h1(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
  void main() {
    vec4 mv = modelViewMatrix * vec4(aAt.xyz, 1.0);
    float seed = h1(dot(aAt.xyz, vec3(31.7, 57.3, 91.1)));
    // Full-face flowers any way round; those seen from the side stand up, more or less.
    float roll = aKind < 0.5 || aKind > 2.5 ? seed * 6.283 : (seed - 0.5) * 2.2;
    float c = cos(roll), s = sin(roll);
    vec2 q = position.xy * aAt.w;
    mv.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c);
    // A little toward the eye, off the branch it grows from.
    mv.xyz *= 1.0 - 0.05 / max(-mv.z, 0.3);
    vDepth = -mv.z;
    vUv = vec2((aKind + 0.5 + position.x * 0.98) / 4.0, position.y * 0.98 + 0.5);
    gl_Position = projectionMatrix * mv;
  }
`;
const fragment = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vec4 t = texture2D(uMap, vUv);
    // Gone within a step of the eye, so none lands on the lens as a blot.
    float a = t.a * smoothstep(0.45, 1.1, vDepth);
    if (a < 0.03) discard;
    gl_FragColor = vec4(t.rgb, a);
  }
`;

export function Blossom() {
  const [data, setData] = useState<number[] | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(fresh('models/ukiyo/blossom.json'))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: number[]) => alive && setData(d))
      .catch((e: unknown) => console.warn('[ukiyo] blossom.json', e));
    return () => {
      alive = false;
    };
  }, []);
  const map = useMemo(() => {
    const t = new THREE.TextureLoader().load(fresh('textures/ukiyo/blossom.png'));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: { uMap: { value: map } },
        // Drawn after the grove's cards behind them, leaving no depth (their own ink line is enough).
        ...COVERS_INK,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    [map],
  );
  const geometry = useMemo(() => {
    if (!data) return null;
    const n = data.length / 5;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = new Float32Array(n * 4);
    const kind = new Float32Array(n);
    // Buds first, flowers over them.
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => data[b * 5 + 4] - data[a * 5 + 4]);
    order.forEach((i, k) => {
      at.set(data.slice(i * 5, i * 5 + 4), k * 4);
      kind[k] = data[i * 5 + 4];
    });
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
    g.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 1));
    g.instanceCount = n;
    return g;
  }, [data]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  useEffect(() => () => (material.dispose(), map.dispose()), [material, map]);
  return geometry ? <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={12} userData={{ bake: 'skip' }} /> : null;
}
