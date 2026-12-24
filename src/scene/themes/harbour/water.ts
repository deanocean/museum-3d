import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { HARBOUR } from '../../../content/rooms/harbour';
import { AIR, AIR_GLSL, MIRROR_LAYER } from './air';

/**
 * The harbour's water: a slow, heavy mirror of the mist, the boat and the
 * willows, laid in as Monet laid it, in flat strokes, with the sun's broken
 * orange path coming toward whoever looks. Only the harbour is mirrored
 * (MIRROR_LAYER), so the lobby is never drawn twice.
 */
export function buildHarbourWater(): Reflector {
  const r = new Reflector(new THREE.PlaneGeometry(130, 110), {
    textureWidth: 1024,
    textureHeight: 640,
    clipBias: 0.002,
    shader: {
      name: 'HarbourWater',
      uniforms: { ...AIR, color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 vMirror;
        varying vec3 vAirW;
        void main() {
          vMirror = textureMatrix * vec4(position, 1.0);
          vAirW = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 color;
        uniform sampler2D tDiffuse;
        varying vec4 vMirror;
        varying vec3 vAirW;
        ${AIR_GLSL}
        void main() {
          vec3 toEye = cameraPosition - vAirW;
          float l = length(toEye);
          vec3 v = toEye / l;
          float d = airOut(vAirW);
          float across = dot(vAirW.xz, vec2(-uOut.z, uOut.x));
          // Low swells running across the view, longer than they are deep.
          vec2 p = vec2(across * 0.55, d * 2.1);
          float n1 = airNoise(p + vec2(uTime * 0.10, uTime * 0.22));
          float n2 = airNoise(p * vec2(2.1, 2.7) + vec2(-uTime * 0.13, uTime * 0.31) + 7.0);
          float n = (n1 - 0.5) * 0.65 + (n2 - 0.5) * 0.35;
          vec4 m = vMirror;
          m.xy += vec2(n * 0.018, n * 0.05) * m.w * smoothstep(0.0, 3.0, l) / (1.0 + 0.09 * l);
          vec3 refl = texture2DProj(tDiffuse, m).rgb;
          float grazing = 1.0 - clamp(v.y, 0.0, 1.0);
          float f = 0.42 + 0.5 * pow(grazing, 3.0);
          vec3 deep = mix(uGround * vec3(0.5, 0.75, 0.78), uMist * 0.45, 0.35);
          vec3 c = mix(deep, refl, f);
          // Strokes: some a shade lighter with the sky, some darker, laid flat.
          c *= 1.0 + 0.34 * n;
          // The sun's path: dabs of orange in the line of the sun, broken by the swells, widening as it comes.
          vec2 flatDir = normalize(-v.xz), sunFlat = normalize(uSunDir.xz);
          float off = flatDir.x * sunFlat.y - flatDir.y * sunFlat.x;
          float width = 0.022 + 0.10 / (1.0 + 0.35 * l);
          float path = exp(-off * off / (width * width)) * step(0.0, dot(flatDir, sunFlat));
          float dab = smoothstep(0.52, 0.68, airNoise(vec2(across * 1.6 + n1, d * 5.5 + uTime * 0.5)) * 0.6 + n2 * 0.4);
          c += uGlow * path * dab * 0.85 * smoothstep(1.0, 4.0, d);
          gl_FragColor = vec4(mix(airColor(-v), c, exp(-airDepth(vAirW))), 1.0);
          #include <colorspace_fragment>
        }`,
    },
  });
  // Plane to the water, its far side out (room-local; the wall's foot stands a hand's breadth into it).
  r.rotation.x = -Math.PI / 2;
  r.position.set(0, HARBOUR.waterY, 0.1 - 55);
  const m = r.material as THREE.ShaderMaterial;
  // Reflector clones what it is given: share the air's uniforms, not copies of them.
  Object.assign(m.uniforms, AIR);
  m.fog = false;
  const render = r.onBeforeRender.bind(r);
  r.onBeforeRender = (...args: Parameters<THREE.Object3D['onBeforeRender']>) => {
    r.getReflectionCamera(args[2]).layers.set(MIRROR_LAYER);
    // Where the mirrored view holds nothing (through the lobby's door, under the horizon a ripple reaches past), there is mist.
    const scene = args[1] as THREE.Scene;
    const { background } = scene;
    scene.background = AIR.uMist.value;
    render(...args);
    scene.background = background;
  };
  return r;
}
