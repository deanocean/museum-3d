import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { GARDEN } from '../../../content/rooms/garden';
import { waterRipples } from '../waterRipples';
import { WARMING } from '../../warm';
import { DAY } from './daylight';

/**
 * Monet's pond: a still mirror of sky, willows and bridge (three's
 * Reflector), broken by a faint shiver, green-brown and clear when looked
 * straight down into, silvered at a grazing look, and lost in the morning
 * haze toward the far shore.
 */
const shader = {
  name: 'GardenWater',
  uniforms: {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    color: { value: new THREE.Color('#ffffff') },
    deep: { value: DAY.deep },
    uTint: { value: DAY.tint },
    uNoon: { value: 0 },
    uSky: { value: new THREE.Color('#6574ac') },
    tDiffuse: { value: null as THREE.Texture | null },
    textureMatrix: { value: new THREE.Matrix4() },
    tRipples: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uSunDir: { value: DAY.sunDir },
    uSunColor: { value: DAY.sunColor },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    #include <fog_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      vec4 mvPosition = viewMatrix * world;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform vec3 deep;
    uniform vec3 uTint;
    uniform float uNoon;
    uniform vec3 uSky;
    uniform sampler2D tDiffuse;
    uniform sampler2D tRipples;
    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    varying vec4 vUv;
    varying vec3 vWorld;
    #include <fog_pars_fragment>
    void main() {
      vec2 p = vWorld.xz * 0.07;
      float r1 = texture2D(tRipples, p + vec2(uTime * 0.008, uTime * 0.005)).r;
      float r2 = texture2D(tRipples, p * 1.9 - vec2(uTime * 0.006, uTime * 0.009)).r;
      vec2 n = (vec2(r1, r2) - 0.5);
      vec3 view = normalize(cameraPosition - vWorld);
      float grazing = 1.0 - clamp(view.y, 0.0, 1.0);
      vec4 uv = vUv;
      // At noon a breath of wind breaks up what the water mirrors: softer, more colour than shape.
      uv.xy += n * 0.012 * uv.w * (0.3 + grazing) * (1.0 + 0.5 * uNoon);
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      // Schlick, with water's 0.02 at normal incidence, softened: a pond is never a perfect mirror.
      float f = 0.58 + 0.38 * pow(grazing, 2.0);
      // The pond's own colour runs through the mirror (green-brown at morning, blue at noon): never a perfect silver.
      vec3 col = mix(deep * (0.9 + 0.2 * r1), refl * uTint, f);
      // Noon: the sky's blue and lilac lie over everything the pond holds, as in the 1906 Water Lilies.
      // Deep violet-blue in the middle distance, paler toward the horizon, with slow lilac and green drifts through it.
      float drift = texture2D(tRipples, vWorld.xz * 0.011 + vec2(uTime * 0.002, 0.0)).r;
      vec3 sky = uSky * mix(vec3(1.0), vec3(1.12, 0.95, 1.08), smoothstep(0.45, 0.75, drift));
      sky = mix(sky, vec3(0.42, 0.55, 0.5), 0.25 * smoothstep(0.55, 0.3, drift));
      sky = mix(sky, vec3(0.72, 0.76, 0.88), smoothstep(0.75, 0.97, grazing));
      col = mix(col, sky, uNoon * 0.42);
      // Sun glitter where the breeze tilts the water toward it.
      vec2 q = vWorld.xz * 2.7;
      float g1 = texture2D(tRipples, q + vec2(uTime * 0.05, -uTime * 0.03)).r + texture2D(tRipples, q.yx * 1.31 - vec2(uTime * 0.04, 0.0)).r - 1.0;
      float g2 = texture2D(tRipples, q.yx * 0.93 - vec2(uTime * 0.03, uTime * 0.045)).r + texture2D(tRipples, q * 1.17 + vec2(0.0, uTime * 0.05)).r - 1.0;
      vec3 nrm = normalize(vec3(g1 * 0.25, 1.0, g2 * 0.25));
      vec3 h = normalize(uSunDir + view);
      col += uSunColor * pow(max(dot(nrm, h), 0.0), 1400.0) * 0.25;
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
};

export function GardenWater() {
  const water = useMemo(() => {
    const r = new Reflector(new THREE.PlaneGeometry(170, 170), {
      // Fine enough across that willow strands and the bridge's rails do not stair-step in the water.
      textureWidth: 1024,
      textureHeight: 640,
      clipBias: 0.002,
      shader,
    });
    r.rotation.x = -Math.PI / 2;
    r.position.set(4, GARDEN.waterY, -8);
    const m = r.material as THREE.ShaderMaterial;
    m.fog = true;
    m.uniforms.tRipples.value = waterRipples();
    // The reflection camera copies the viewer's layers; keep it to layer 0 so small plants are not mirrored.
    const render = r.onBeforeRender.bind(r);
    r.onBeforeRender = (...args: Parameters<THREE.Object3D['onBeforeRender']>) => {
      // (Not for the unseen first draw of a piece at a time: it would draw the whole garden at once.)
      if (WARMING.on) return;
      r.getReflectionCamera(args[2]).layers.set(0);
      render(...args);
    };
    return r;
  }, []);
  useEffect(() => () => water.dispose(), [water]);
  useFrame((_, delta) => {
    const u = (water.material as THREE.ShaderMaterial).uniforms;
    u.uTime.value += delta;
    u.uNoon.value = DAY.t;
  });
  return <primitive object={water} />;
}
