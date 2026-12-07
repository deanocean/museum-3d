import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Vec2 } from '../../content/types';
import { bounds } from '../../lib/geometry';

/**
 * A few fireflies drifting low over an area (the pool and its edges). Soft
 * round additive sprites that pulse slowly, each on its own phase.
 */
interface MotesProps {
  area: readonly Vec2[];
  count?: number;
  color?: string;
  /** Lowest and highest float height, metres. */
  heights?: [number, number];
  /** Sprite size in px at 1 m (on a 900 px tall view). */
  size?: number;
  brightness?: number;
  /** Pulse like fireflies (true) or shimmer steadily like dust (false). */
  pulse?: boolean;
}

export function Fireflies({
  area,
  count = 30,
  color = '#ffd27a',
  heights = [0.3, 2.0],
  size = 14,
  brightness = 1,
  pulse = true,
}: MotesProps) {
  const areaKey = JSON.stringify(area);
  const { geometry, material } = useMemo(() => {
    const b = bounds(area);
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = b.cx + (Math.random() - 0.5) * (b.w + 1.2);
      pos[i * 3 + 1] = heights[0] + Math.pow(Math.random(), 1.6) * (heights[1] - heights[0]);
      pos[i * 3 + 2] = b.cz + (Math.random() - 0.5) * (b.d + 1.2);
      seed[i] = Math.random();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(color).multiplyScalar(brightness) },
        uScale: { value: 1 },
        uSize: { value: size },
        uPulse: { value: pulse ? 1 : 0 },
      },
      vertexShader: /* glsl */ `
        attribute float seed;
        uniform float uTime;
        uniform float uScale;
        uniform float uSize;
        uniform float uPulse;
        varying float vGlow;
        void main() {
          float t = uTime * (0.25 + seed * 0.2) + seed * 50.0;
          vec3 p = position + vec3(sin(t) * 0.35, sin(t * 1.3 + seed * 6.0) * 0.18, cos(t * 0.8) * 0.35);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          // Pulse on a 2–4 s cycle; mostly dim, briefly bright.
          float pulse = 0.5 + 0.5 * sin(uTime * (1.6 + seed * 1.5) + seed * 30.0);
          vGlow = mix(0.6 + 0.4 * pulse, 0.15 + 0.85 * pow(pulse, 3.0), uPulse);
          gl_PointSize = uSize * (1.0 + 0.7 * vGlow) * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float core = smoothstep(0.35, 0.0, d);
          float halo = smoothstep(1.0, 0.0, d) * 0.25;
          gl_FragColor = vec4(uColor * (core * 2.2 + halo) * vGlow, 1.0);
        }`,
    });
    return { geometry, material };
    // Keyed by value, so a parent re-render with equal (but new) arrays keeps the motes where they are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey, count, color, heights[0], heights[1], size, brightness, pulse]);
  useEffect(() => () => (geometry.dispose(), material.dispose()), [geometry, material]);

  useFrame(({ size, viewport }, delta) => {
    material.uniforms.uTime.value += delta;
    // Keep the sprite size steady in screen pixels whatever the resolution.
    material.uniforms.uScale.value = (size.height * viewport.dpr) / 900;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
