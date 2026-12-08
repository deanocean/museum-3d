import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { waterRipples } from './waterRipples';

/**
 * Still, black water: a true planar mirror (three's Reflector) with a custom
 * shader that ripples the reflection gently, darkens it looking straight down
 * and brightens it at grazing angles (Fresnel), the way a pool does at night.
 */
const shader = {
  name: 'WaterMirror',
  uniforms: {
    color: { value: new THREE.Color('#c2cfee') },
    deep: { value: new THREE.Color('#0a1224') },
    tDiffuse: { value: null as THREE.Texture | null },
    textureMatrix: { value: new THREE.Matrix4() },
    tRipples: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uClarity: { value: 0.45 },
    uRipple: { value: 1 },
    // Moonlight glittering on the water: world direction to the moon, and whether there is one.
    uMoon: { value: new THREE.Vector3(0, 1, 0) },
    uMoonOn: { value: 0 },
    // Rings spreading from the visitor's steps: xz where, and the time they began.
    uDrops: { value: Array.from({ length: 10 }, () => new THREE.Vector3(0, 0, -1e3)) },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform vec3 deep;
    uniform sampler2D tDiffuse;
    uniform sampler2D tRipples;
    uniform float uTime;
    uniform float uClarity;
    uniform float uRipple;
    uniform vec3 uDrops[10];
    uniform vec3 uMoon;
    uniform float uMoonOn;
    varying vec4 vUv;
    varying vec3 vWorld;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec2 p = vWorld.xz * 0.18;
      float r1 = texture2D(tRipples, p + vec2(uTime * 0.010, uTime * 0.006)).r;
      float r2 = texture2D(tRipples, p * 1.7 - vec2(uTime * 0.007, uTime * 0.011)).r;
      vec2 offset = vec2(r1 - 0.5, r2 - 0.5) * 0.018 * uRipple;
      // Rings from footsteps: a few wavefronts spreading at 0.8 m/s, fading over ~3 s.
      float glint = 0.0;
      for (int i = 0; i < 10; i++) {
        vec2 d = vWorld.xz - uDrops[i].xy;
        float age = uTime - uDrops[i].z;
        if (age < 0.0 || age > 4.0) continue;
        float dist = length(d);
        float k = (dist - age * 0.8) * 14.0;
        float wave = sin(k) * exp(-k * k * 0.02) * exp(-age * 0.9) / (1.0 + dist * 1.5);
        offset += (d / max(dist, 1e-3)) * wave * 0.03;
        glint += max(wave, 0.0);
      }
      vec4 coord = vUv;
      coord.xy += offset * coord.w;
      vec3 refl = texture2DProj(tDiffuse, coord).rgb;
      vec3 view = normalize(cameraPosition - vWorld);
      float fresnel = uClarity + (1.0 - uClarity) * pow(1.0 - clamp(view.y, 0.0, 1.0), 3.0);
      vec3 outCol = mix(deep, refl * color, fresnel) + vec3(0.35, 0.42, 0.6) * glint * 0.05;
      if (uMoonOn > 0.5) {
        // Tiny wavelets catching the moon: a path of glitter toward it.
        // Two layers at unrelated scales and angles, so the texture's tiling never shows.
        vec2 q = vWorld.xz;
        vec2 qa = mat2(0.82, -0.57, 0.57, 0.82) * q * 1.37;
        vec2 qb = mat2(0.31, 0.95, -0.95, 0.31) * q * 3.11;
        float n1 = texture2D(tRipples, qa + vec2(uTime * 0.03, -uTime * 0.02)).r + texture2D(tRipples, qb - vec2(uTime * 0.05, 0.0)).r - 1.0;
        float n2 = texture2D(tRipples, qa.yx * 1.13 - vec2(uTime * 0.025, uTime * 0.035)).r + texture2D(tRipples, qb.yx * 0.87 + vec2(0.0, uTime * 0.04)).r - 1.0;
        vec3 nrm = normalize(vec3(n1 * 0.3, 1.0, n2 * 0.3));
        vec3 r = reflect(-view, nrm);
        float m = max(dot(r, uMoon), 0.0);
        outCol += vec3(1.0, 0.92, 0.78) * (pow(m, 1400.0) * 1.4 + pow(m, 160.0) * 0.035);
      }
      gl_FragColor = vec4(outCol, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/**
 * clarity: how much sky the water shows looking straight down (0.45 a pool at night, near 1 a black mirror).
 * tint: multiplies the reflection (linear); the default darkens and cools it like real water.
 * ripple: strength of the gentle ripples in the reflection (0 = glass).
 */
export function WaterMirror({
  geometry,
  resolutionScale = 0.75,
  clarity = 0.45,
  tint = '#c2cfee',
  ripple = 1,
  wake = false,
  moon,
  onReflect,
}: {
  geometry: THREE.BufferGeometry;
  resolutionScale?: number;
  clarity?: number;
  tint?: string;
  ripple?: number;
  /** Spread rings from where the visitor walks. */
  wake?: boolean;
  /** World direction to a moon whose light glitters on the water (may be changed later). */
  moon?: THREE.Vector3;
  /** Called around the reflection pass, to leave things out of the reflection (the moon's disc). */
  onReflect?: { before?: () => void; after?: () => void };
}) {
  const hooks = useRef<{ before?: () => void; after?: () => void }>({});
  hooks.current = onReflect ?? {};
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const mirror = useMemo(() => {
    const m = new Reflector(geometry, {
      shader,
      textureWidth: 1024,
      textureHeight: 1024,
      clipBias: 0.002,
      // The ripple distortion hides aliasing, so skip MSAA here.
      multisample: 4,
    });
    const mat = m.material as THREE.ShaderMaterial;
    mat.uniforms.tRipples.value = waterRipples();
    // The reflection camera is a clone of the viewer's camera, layers included;
    // keep it to layer 0 so things on other layers (constellation lines) are not mirrored.
    const render = m.onBeforeRender.bind(m);
    m.onBeforeRender = (...args: Parameters<THREE.Object3D['onBeforeRender']>) => {
      m.getReflectionCamera(args[2]).layers.set(0);
      hooks.current.before?.();
      render(...args);
      hooks.current.after?.();
    };
    return m;
  }, [geometry]);
  (mirror.material as THREE.ShaderMaterial).uniforms.uClarity.value = clarity;
  (mirror.material as THREE.ShaderMaterial).uniforms.color.value.set(tint);
  (mirror.material as THREE.ShaderMaterial).uniforms.uRipple.value = ripple;
  if (moon) (mirror.material as THREE.ShaderMaterial).uniforms.uMoon.value = moon;
  (mirror.material as THREE.ShaderMaterial).uniforms.uMoonOn.value = moon ? 1 : 0;

  useEffect(() => {
    mirror.getRenderTarget().setSize(Math.round(size.width * dpr * resolutionScale), Math.round(size.height * dpr * resolutionScale));
  }, [mirror, size, dpr, resolutionScale]);
  useEffect(() => () => mirror.dispose(), [mirror]);

  const lastDrop = useRef(new THREE.Vector2(Infinity, Infinity));
  const nextDrop = useRef(0);
  useFrame(({ camera }, delta) => {
    const u = (mirror.material as THREE.ShaderMaterial).uniforms;
    u.uTime.value += delta;
    if (!wake) return;
    // A ring each stride, where the visitor's feet are.
    const { x, z } = camera.position;
    if (lastDrop.current.distanceTo(new THREE.Vector2(x, z)) > 0.7) {
      const first = !Number.isFinite(lastDrop.current.x);
      lastDrop.current.set(x, z);
      if (!first) {
        u.uDrops.value[nextDrop.current].set(x, z, u.uTime.value);
        nextDrop.current = (nextDrop.current + 1) % u.uDrops.value.length;
      }
    }
  });

  return <primitive object={mirror} />;
}
