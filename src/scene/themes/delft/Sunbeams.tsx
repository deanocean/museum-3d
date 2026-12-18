import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';

/** A window in the room's local frame: a rectangle in the plane z = `z`, spanning x0..x1 and y0..y1. */
export interface WindowRect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z: number;
}

const beamVertex = /* glsl */ `
  attribute float aT;
  attribute float aS;
  varying float vT;
  varying float vS;
  varying vec3 vWorld;
  void main() {
    vT = aT;
    vS = aS;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const beamFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uDensity;
  varying float vT;
  varying float vS;
  varying vec3 vWorld;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(17.1, 31.7, 11.3))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  void main() {
    // Brightest by the window, fading toward the floor; slow drifting haze.
    float t = clamp(vT, 0.0, 1.0);
    float fade = (1.0 - t) * (1.0 - t) * 0.8 + 0.2 * (1.0 - t);
    float haze = 0.65 + 0.35 * noise(vWorld * 1.7 + vec3(uTime * 0.05, uTime * 0.02, 0.0));
    // Feathered across each face, so the shaft has no ruled edges where its faces meet or pass into a wall,
    // and thinning out where it meets the floor; gone when one stands in it.
    float edge = smoothstep(0.0, 0.35, vS) * smoothstep(1.0, 0.65, vS);
    float tail = 1.0 - smoothstep(0.6, 1.0, t);
    float near = smoothstep(0.6, 1.8, distance(cameraPosition, vWorld));
    gl_FragColor = vec4(uColor * uDensity * fade * haze * edge * tail * near, 1.0);
  }
`;

const moteVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixel;
  attribute float aSeed;
  varying float vTw;
  void main() {
    vec3 p = position;
    // Each speck drifts on its own slow loop, as dust does in still air.
    p += vec3(sin(uTime * 0.11 + aSeed * 6.0), sin(uTime * 0.07 + aSeed * 9.0) * 0.6, cos(uTime * 0.09 + aSeed * 4.0)) * 0.12;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uPixel * 0.012 / max(-mv.z, 0.3), 1.0, 4.0);
    // Glints as a speck turns.
    vTw = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (0.8 + aSeed * 1.7) + aSeed * 40.0), 4.0);
  }
`;
const moteFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vTw;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(uColor * a * vTw, 1.0);
  }
`;

/**
 * Shafts of sun through the windows and the dust turning in them. Each
 * shaft runs from the window along the sun's direction down to the floor;
 * it is drawn additively, brightest at the glass.
 */
export function Sunbeams({ windows, sunDir, density = 0.05, motesPerBeam = 260 }: { windows: WindowRect[]; sunDir: THREE.Vector3; density?: number; motesPerBeam?: number }) {
  const { beams, motes, beamMat, moteMat } = useMemo(() => {
    const d = sunDir.clone().normalize().negate(); // the way the light travels
    const beams: THREE.BufferGeometry[] = [];
    const motePos: number[] = [];
    const moteSeed: number[] = [];
    for (const w of windows) {
      const near = [
        new THREE.Vector3(w.x0, w.y0, w.z),
        new THREE.Vector3(w.x1, w.y0, w.z),
        new THREE.Vector3(w.x1, w.y1, w.z),
        new THREE.Vector3(w.x0, w.y1, w.z),
      ];
      // Each corner travels until it meets the floor.
      const far = near.map((p) => p.clone().addScaledVector(d, p.y / -d.y));
      // Each side its own quad, so it can be feathered across (aS 0…1) and along (aT 0 at the glass, 1 at the floor).
      const pos: number[] = [];
      const t: number[] = [];
      const sAt: number[] = [];
      const idx: number[] = [];
      for (let k = 0; k < 4; k++) {
        const a = k;
        const b = (k + 1) % 4;
        const base = k * 4;
        [near[a], near[b], far[b], far[a]].forEach((p) => pos.push(p.x, p.y, p.z));
        t.push(0, 0, 1, 1);
        sAt.push(0, 1, 1, 0);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
      g.setAttribute('aS', new THREE.Float32BufferAttribute(sAt, 1));
      g.setIndex(idx);
      beams.push(g);
      for (let k = 0; k < motesPerBeam; k++) {
        const u = Math.random();
        const v = Math.random();
        const s = Math.random() * 0.8;
        const base = new THREE.Vector3(w.x0 + (w.x1 - w.x0) * u, w.y0 + (w.y1 - w.y0) * v, w.z);
        const p = base.addScaledVector(d, (base.y / -d.y) * s);
        motePos.push(p.x, p.y, p.z);
        moteSeed.push(Math.random());
      }
    }
    const motes = new THREE.BufferGeometry();
    motes.setAttribute('position', new THREE.Float32BufferAttribute(motePos, 3));
    motes.setAttribute('aSeed', new THREE.Float32BufferAttribute(moteSeed, 1));
    const beamMat = new THREE.ShaderMaterial({
      vertexShader: beamVertex,
      fragmentShader: beamFragment,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#fff0d0') }, uDensity: { value: density } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const moteMat = new THREE.ShaderMaterial({
      vertexShader: moteVertex,
      fragmentShader: moteFragment,
      uniforms: { uTime: { value: 0 }, uPixel: { value: 900 }, uColor: { value: new THREE.Color(0.9, 0.82, 0.66) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { beams, motes, beamMat, moteMat };
  }, [windows, sunDir, density, motesPerBeam]);
  useFrame((state) => {
    beamMat.uniforms.uTime.value = state.clock.elapsedTime;
    moteMat.uniforms.uTime.value = state.clock.elapsedTime;
    moteMat.uniforms.uPixel.value = state.size.height * state.viewport.dpr;
  });
  return (
    <group>
      {beams.map((g, i) => (
        <mesh key={i} geometry={g} material={beamMat} renderOrder={3} frustumCulled={false} />
      ))}
      <points geometry={motes} material={moteMat} renderOrder={4} frustumCulled={false} />
    </group>
  );
}
