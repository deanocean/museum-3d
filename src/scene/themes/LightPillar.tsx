import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

/**
 * What holds a painting up in the night hall: a slender column of soft light
 * rising out of the water to the bottom of the frame, with light drifting up
 * it, and a glowing ripple where it meets the water. Its reflection draws a
 * long streak of light on the water, like a lamp across a lake.
 */
const pillarVertex = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying float vH;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vH = uv.y;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const pillarFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uSeed;
  uniform float uBeam;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying float vH;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  float noise(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
  void main() {
    vec3 v = normalize(cameraPosition - vWorld);
    // Bright thin core, soft edges, whatever side it is seen from.
    float facing = abs(dot(normalize(vNormalW), v));
    float core = mix(pow(facing, 8.0) * 0.5 + pow(facing, 2.0) * 0.18, pow(facing, 2.2) * 0.32, uBeam);
    // Fades in from the water and out just under the frame.
    float along = smoothstep(0.0, 0.25, vH) * (0.35 + 0.65 * smoothstep(0.3, 0.97, vH)) * smoothstep(1.0, 0.93, vH);
    // A beam widening upward: faint at its narrow foot, fullest where it meets the frame.
    along = mix(along, smoothstep(0.0, 0.15, vH) * (0.2 + 0.8 * vH * vH) * smoothstep(1.0, 0.9, vH), uBeam);
    // Light drifting slowly upward.
    float drift = 0.75 + 0.25 * noise(vH * 9.0 - uTime * 0.6 + uSeed) + 0.2 * noise(vH * 23.0 - uTime * 1.3 + uSeed * 3.0);
    gl_FragColor = vec4(uColor * core * along * drift, 1.0);
  }
`;

const footFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float glow = exp(-r * r * 40.0) * 0.35;
    // Rings spreading from beneath the work without pause: four at once, evenly
    // staggered, each fading as it widens. Soft, and never thinner than a couple
    // of pixels, so they do not shimmer or break up when seen at a low angle.
    float px = fwidth(r) * 1.5;
    float rings = 0.0;
    for (int i = 0; i < 4; i++) {
      float ph = fract(uTime * 0.1 + float(i) / 4.0 + uSeed);
      float radius = 0.08 + ph * 0.92;
      float w = max(0.012 + ph * 0.014, px);
      float d = (r - radius) / w;
      rings += exp(-d * d) * smoothstep(0.0, 0.1, ph) * (1.0 - ph) * (1.0 - ph) * 0.5 * min(1.0, 0.014 / w + 0.3);
    }
    gl_FragColor = vec4(uColor * (glow + rings) * smoothstep(1.0, 0.85, r), 1.0);
  }
`;
const footVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

export function LightPillar({
  position,
  height,
  color = '#ffe6c4',
  seed = 0,
  pillar = true,
  topRadius = 0.06,
}: {
  position: [number, number];
  height: number;
  color?: string;
  seed?: number;
  /** Draw the column; without it, only the glow and rings on the water. */
  pillar?: boolean;
  /** Radius at the top: wider makes a beam that spreads upward to the frame. */
  topRadius?: number;
}) {
  const materials = useMemo(() => {
    const uniforms = { uColor: { value: new THREE.Color(color).multiplyScalar(0.9) }, uTime: { value: 0 }, uSeed: { value: seed }, uBeam: { value: topRadius > 0.2 ? 1 : 0 } };
    const common = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false } as const;
    return {
      pillar: new THREE.ShaderMaterial({ vertexShader: pillarVertex, fragmentShader: pillarFragment, uniforms, side: THREE.DoubleSide, ...common }),
      foot: new THREE.ShaderMaterial({
        vertexShader: footVertex,
        fragmentShader: footFragment,
        uniforms: { ...uniforms, uColor: { value: new THREE.Color(color).multiplyScalar(0.5) } },
        ...common,
      }),
    };
  }, [color, seed, topRadius]);
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
  useFrame((_, delta) => {
    materials.pillar.uniforms.uTime.value += delta;
    materials.foot.uniforms.uTime.value = materials.pillar.uniforms.uTime.value;
  });
  return (
    <group position={[position[0], 0, position[1]]} userData={{ bake: 'skip' }}>
      {pillar && (
        <mesh position-y={height / 2} material={materials.pillar}>
          <cylinderGeometry args={[topRadius, topRadius > 0.2 ? 0.025 : 0.04, height, 32, 1, true]} />
        </mesh>
      )}
      <mesh position-y={0.003} rotation-x={-Math.PI / 2} material={materials.foot}>
        <planeGeometry args={[1.5, 1.5]} />
      </mesh>
    </group>
  );
}
