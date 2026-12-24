import * as THREE from 'three';
import { HARBOUR } from '../../../content/rooms/harbour';
import { WORLD } from '../../../world/world';
import { swayHead, swayVertex, WIND } from '../garden/wind';

/**
 * The harbour's air. Everything out there (and the boat, wherever it goes)
 * carries its own light and its own mist, and takes none from the scene's
 * lights or fog. So it looks the same from inside the lobby, through the
 * door, as from the quay; it adds no light to the lobby's; and the boat does
 * not change as it passes from the one world into the other.
 *
 * The mist lies over the water: none indoors, a breath of it at the quay,
 * thicker the farther out (`profile`), summed along each line of sight. On
 * the boat's way it closes in all round besides (`thick`, per metre).
 */
const placed = WORLD.rooms.find((r) => r.def.id === 'harbour')!.placement;
const turn = new THREE.Matrix4().makeRotationY(placed.rotation);
/** Straight out over the water, world space. */
const OUT = new THREE.Vector3(0, 0, -1).applyMatrix4(turn);

/** A direction `right` degrees to the right of straight out and `up` degrees up, world space. */
function heading(right: number, up: number) {
  const r = THREE.MathUtils.degToRad(right);
  const u = THREE.MathUtils.degToRad(up);
  return new THREE.Vector3(Math.sin(r) * Math.cos(u), Math.sin(u), -Math.cos(r) * Math.cos(u)).applyMatrix4(turn);
}

/** Dawn at the harbour, after Monet's Impression, Sunrise: blue-grey and sea-green, the sun's orange in the mist but no sun. */
export const DAWN = {
  mist: new THREE.Color().setRGB(0.235, 0.325, 0.36),
  high: new THREE.Color().setRGB(0.17, 0.235, 0.32),
  glow: new THREE.Color().setRGB(1.0, 0.42, 0.17),
  sunDir: heading(HARBOUR.sun.right, HARBOUR.sun.up),
  sun: new THREE.Color().setRGB(0.95, 0.47, 0.24),
  sky: new THREE.Color().setRGB(0.52, 0.64, 0.7),
  ground: new THREE.Color().setRGB(0.24, 0.29, 0.29),
};

/** The uniforms every material here shares, changed in place. */
export const AIR = {
  /** Distance out from the wall: dot(xyz, world) + w. */
  uOut: { value: new THREE.Vector4(OUT.x, OUT.y, OUT.z, -OUT.dot(new THREE.Vector3(placed.position[0], 0, placed.position[1]))) },
  /** 1 at the harbour, 0 in the garden (whose fog is uExp2). */
  uProfile: { value: 1 },
  uThick: { value: 0 },
  uExp2: { value: 0 },
  uMist: { value: DAWN.mist.clone() },
  uHigh: { value: DAWN.high.clone() },
  uGlow: { value: DAWN.glow.clone() },
  uSunDir: { value: DAWN.sunDir.clone() },
  uSun: { value: DAWN.sun.clone() },
  uSky: { value: DAWN.sky.clone() },
  uGround: { value: DAWN.ground.clone() },
  uTime: { value: 0 },
};

export const AIR_GLSL = /* glsl */ `
uniform vec4 uOut;
uniform float uProfile, uThick, uExp2, uTime;
uniform vec3 uMist, uHigh, uGlow, uSunDir, uSun, uSky, uGround;
float airHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float airNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(airHash(i), airHash(i + vec2(1, 0)), u.x), mix(airHash(i + vec2(0, 1)), airHash(i + vec2(1, 1)), u.x), u.y);
}
float airOut(vec3 w) { return dot(uOut.xyz, w) + uOut.w; }
// The mist met on the way out to d: nothing indoors, thin over the lawn and the quay, thickening from 10 to 20 m, even beyond.
float airSum(float d) {
  d = max(d, 0.0);
  float b = clamp(d - 10.0, 0.0, 10.0);
  return 0.007 * d + 0.0027 * b * b + 0.054 * max(d - 20.0, 0.0);
}
float airDepth(vec3 w) {
  float l = distance(w, cameraPosition);
  float a = airOut(cameraPosition), b = airOut(w);
  float k = b - a;
  float mean = abs(k) < 0.08 ? (airSum(a + 0.05) - airSum(a - 0.05)) / 0.1 : (airSum(b) - airSum(a)) / k;
  // It lies on the water: what stands high looks out over some of it.
  float low = mix(1.0, 0.62, smoothstep(0.0, 9.0, 0.5 * (w.y + cameraPosition.y)));
  return l * (mean * low * uProfile + uThick) + uExp2 * uExp2 * l * l;
}
// What the mist looks like that way: sea-green low down, bluer above, broad drifts of lilac and green
// through it, and dawn on the side the sun is.
vec3 airColor(vec3 dir) {
  float up = clamp(dir.y, 0.0, 1.0);
  vec3 c = mix(uMist, uHigh, smoothstep(0.02, 0.6, up));
  vec2 q = normalize(dir.xz + 1e-4) * 2.6 + vec2(dir.y * 1.5, dir.y * 5.5);
  float n1 = airNoise(q + vec2(uTime * 0.012, 0.0));
  float n2 = airNoise(q * 2.3 + vec2(-uTime * 0.02, 4.0));
  c *= mix(vec3(0.93, 0.95, 1.04), vec3(1.05, 1.06, 1.0), smoothstep(0.2, 0.8, n1 * 0.65 + n2 * 0.35));
  float s = max(dot(dir, uSunDir), 0.0);
  float s2 = s * s, s8 = s2 * s2; s8 *= s8;
  // The sun itself is behind the mist: only that side of it is lighter, warm and wide, with no centre to it.
  c += uGlow * (0.13 * s8 + 0.05 * s2) * (1.0 - 0.6 * up);
  return c;
}`;

const LIT_GLSL = /* glsl */ `
vec3 airLight(vec3 n, vec3 toEye, float leaf) {
  vec3 l = mix(uGround, uSky, n.y * 0.5 + 0.5);
  // A big soft sun: it wraps a little round what it lights.
  l += uSun * max((dot(n, uSunDir) + 0.25) / 1.25, 0.0);
  // Leaves between the eye and the sun let it through.
  l += uSun * leaf * 1.2 * pow(max(dot(-toEye, uSunDir), 0.0), 6.0);
  return l;
}`;

/** Up in the crown, where the leaf cards mass together, they are broken up into tufts with sky between. */
const RAGGED = /* glsl */ `
float airTuft = airNoise(vec2(vAirW.x + vAirW.z, vAirW.y * 0.8) * 5.0) * 0.55 + airNoise(vec2(vAirW.x - vAirW.z, vAirW.y) * 13.0) * 0.45;
if (airTuft < 0.5 * smoothstep(3.6, 6.5, vAirW.y)) discard;
`;

export interface AirOptions extends THREE.MeshBasicMaterialParameters {
  /** A plant: lit through from behind, its normals never turned to the viewer. */
  leaf?: boolean;
  /** Moves in the breeze (garden/wind.ts); 'roses' only trembles. */
  sway?: 'willow' | 'reeds' | 'roses';
  /** Its top dissolves into the mist: from this world height, to this one where most of it is gone. */
  lost?: [number, number];
  /** A soft shine of the sun and sky on it, 0..1. */
  gloss?: number;
  /** Unlit: its colour as given (a lantern's flame, a far silhouette). */
  unlit?: boolean;
  /** Quietens the map's own pattern: how much of it stays (0..1), round this mean value of it. */
  calm?: { keep: number; mean: number };
  /** Darker toward the waterline, green and wet, from this world height down. */
  wetBelow?: number;
}

/** A material of the harbour: lit by its lightmap if it has one, else by the dawn itself, and seen through its mist. */
export function airMaterial({ leaf, sway, gloss = 0, unlit, lost, calm, wetBelow, ...params }: AirOptions): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ fog: false, ...params });
  const lit = !unlit && !params.lightMap;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, AIR);
    shader.uniforms.uWindTime = { get value() { return WIND.time; } } as unknown as THREE.IUniform;
    shader.vertexShader =
      `varying vec3 vAirW;\nvarying vec3 vAirN;\nvarying float vAirShade;\n${sway ? swayHead(sway === 'roses' ? 'willow' : sway) : ''}\n` +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          sway === 'roses'
            ? /* glsl */ `#include <begin_vertex>
            transformed.x += sin(uWindTime * 1.1 + color.g * 6.283) * 0.006;
            transformed.y += cos(uWindTime * 0.9 + color.g * 9.0) * 0.005;
            vShade = color.r;`
            : sway
              ? swayVertex(sway)
              : '#include <begin_vertex>',
        )
        .replace(
          '#include <project_vertex>',
          /* glsl */ `#include <project_vertex>
          vec4 airW = vec4(transformed, 1.0);
          vec3 airN = normal;
          #ifdef USE_INSTANCING
          airW = instanceMatrix * airW;
          airN = mat3(instanceMatrix) * airN;
          #endif
          vAirW = (modelMatrix * airW).xyz;
          vAirN = normalize(mat3(modelMatrix) * airN + vec3(0.0, 1e-5, 0.0));
          vAirShade = ${sway === 'willow' ? 'mix(0.5, 1.0, vShade)' : sway === 'roses' ? 'mix(0.32, 1.0, vShade)' : '1.0'};`,
        );
    shader.fragmentShader =
      `varying vec3 vAirW;\nvarying vec3 vAirN;\nvarying float vAirShade;\n${AIR_GLSL}\n${LIT_GLSL}\n` +
      shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
${lost ? RAGGED : ''}${calm ? `diffuseColor.rgb = mix(diffuse * ${calm.mean.toFixed(3)}, diffuseColor.rgb, ${calm.keep.toFixed(2)});` : ''}`).replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        vec3 airV = normalize(cameraPosition - vAirW);
        vec3 airNf = normalize(vAirN)${leaf ? '' : ' * (gl_FrontFacing ? 1.0 : -1.0)'};
        ${lit ? `outgoingLight = diffuseColor.rgb * vAirShade * airLight(airNf, airV, ${leaf ? '1.0' : '0.0'});` : ''}
        ${wetBelow !== undefined ? `outgoingLight *= mix(vec3(0.34, 0.42, 0.33), vec3(1.0), smoothstep(-0.02, 0.34, vAirW.y - (${wetBelow.toFixed(3)}) + 0.1 * airNoise(vAirW.xz * 3.0 + vAirW.y)));` : ''}
        ${gloss > 0 ? `outgoingLight += ${gloss.toFixed(3)} * (uSun * 2.5 * pow(max(dot(airNf, normalize(airV + uSunDir)), 0.0), 60.0) + uSky * 0.35 * pow(1.0 - max(dot(airNf, airV), 0.0), 4.0));` : ''}
        outgoingLight = mix(airColor(-airV), outgoingLight, exp(-airDepth(vAirW))${lost ? ` * (1.0 - 0.72 * smoothstep(${lost[0].toFixed(1)}, ${lost[1].toFixed(1)}, vAirW.y))` : ''});
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `air-${lit}-${leaf}-${sway}-${gloss}-${wetBelow}-${lost}-${calm?.keep}-${calm?.mean}`;
  return m;
}

/** A see-through material whose colour is the mist's own: `alpha` is a GLSL expression over vAirW (world), vUv, depth. */
export function mistMaterial(alpha: string, side: THREE.Side = THREE.DoubleSide): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...AIR },
    vertexShader: /* glsl */ `
      varying vec3 vAirW; varying vec2 vUv;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vAirW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vAirW; varying vec2 vUv;
      ${AIR_GLSL}
      void main() {
        float depth = airDepth(vAirW);
        gl_FragColor = vec4(airColor(normalize(vAirW - cameraPosition)), clamp(${alpha}, 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side,
    fog: false,
  });
}

/** Things mirrored in the harbour's water are on this layer besides their own. */
export const MIRROR_LAYER = 10;
