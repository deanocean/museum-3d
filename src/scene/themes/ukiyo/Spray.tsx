import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { SEA } from './FarWorld';
import { SEA_CLOCK, swellGlsl } from './swell';

/**
 * Spray off the big rollers' crests (swell.ts): white flecks thrown up and ahead of the claws, falling
 * into the hollow like Hokusai's snow over the little Fuji. Each fleck belongs to a stretch of
 * sea; when a crest big enough to break runs through it, it flies, drawn as a flat round dot.
 */

const FLECKS = 2600;
/** The open sea they are scattered over, room-local [x0, z0, x1, z1]. */
const FIELD = [-62, -74, -8, 34] as const;

const vertex = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uTime;
  uniform float uPixel;
  uniform float uSea;
  varying float vShown;
  ${swellGlsl}
  void main() {
    // Its place along and across the crest that is passing.
    vec2 home = vec2(mix(${FIELD[0].toFixed(1)}, ${FIELD[2].toFixed(1)}, aSeed.x), mix(${FIELD[1].toFixed(1)}, ${FIELD[3].toFixed(1)}, aSeed.y));
    vec4 w = swWave(home, uTime);
    // Slide the point to its wave's crest: it travels with it, handed on from wave to wave.
    float ahead = (0.6 - w.y) * 27.0;
    vec2 p = home + SW_DIR * ahead;
    vec4 c = swWave(p, uTime);
    float a = c.z;
    vec3 lip = swell(p, uTime);
    float life = fract(uTime * (0.35 + 0.3 * aSeed.z) + aSeed.w * 9.0);
    // Off the lip, up a little and forward, then down.
    float throwUp = (0.5 + 1.1 * aSeed.z) * min(a / 5.0, 1.3);
    vec3 fly = vec3(SW_DIR.x, 0.0, SW_DIR.y) * (0.2 + 2.6 * life * (0.4 + aSeed.w));
    fly.y = throwUp * (2.6 * life - 4.2 * life * life) + 0.15;
    fly.xz += vec2(-SW_DIR.y, SW_DIR.x) * (aSeed.w - 0.5) * 1.6;
    vec3 at = vec3(p.x, uSea, p.y) + lip + fly;
    vec4 mv = modelViewMatrix * vec4(at, 1.0);
    vShown = step(2.6, a) * step(fract(aSeed.w * 5.3), (a - 2.2) / 3.5) * step(length(mv.xyz), 60.0) * (1.0 - step(0.92, life));
    gl_Position = projectionMatrix * mv;
    float size = mix(0.05, 0.17, aSeed.z * aSeed.z) * (1.0 - 0.45 * life);
    gl_PointSize = vShown > 0.5 ? max(size / max(-mv.z, 1.0) / uPixel, 1.6) : 0.0;
  }
`;
const fragment = /* glsl */ `
  varying float vShown;
  void main() {
    if (vShown < 0.5 || length(gl_PointCoord - 0.5) > 0.5) discard;
    gl_FragColor = vec4(0.88, 0.835, 0.73, 1.0);
  }
`;

export function Spray() {
  const { geometry, material } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const seed = new Float32Array(FLECKS * 4);
    for (let i = 0; i < seed.length; i++) {
      const s = Math.sin((i + 3) * 43.1337) * 24634.6345;
      seed[i] = s - Math.floor(s);
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FLECKS * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const m = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { uTime: { value: 0 }, uPixel: { value: 0.001 }, uSea: { value: SEA } },
      // Drawn after the solid world, leaving no depth, so the key block cuts no ring round each dot.
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    return { geometry: g, material: m };
  }, []);
  useEffect(() => () => (geometry.dispose(), material.dispose()), [geometry, material]);
  useFrame(({ camera, size, gl }) => {
    material.uniforms.uTime.value = SEA_CLOCK.t;
    material.uniforms.uPixel.value = (2 * Math.tan((((camera as THREE.PerspectiveCamera).fov ?? 60) * Math.PI) / 360)) / (size.height * gl.getPixelRatio());
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={15} userData={{ bake: 'skip' }} />;
}
