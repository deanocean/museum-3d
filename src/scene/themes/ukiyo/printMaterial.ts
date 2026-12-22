import * as THREE from 'three';

/**
 * The floating world's one surface: a colour laid flat from a carved block,
 * as on a woodblock print. No highlights, no cast shadows: only the block's
 * colour on faces turned to the light, a second, cooler block on faces
 * turned away, and what the carver cut into the wood:
 *
 *  - `grain`: the woodgrain the block prints into a flat colour (mokume);
 *  - `planks`: boards laid side by side, with dark seams and staggered ends;
 *  - `fade`: a bokashi, the colour wiped toward another up or down the form.
 *
 * Ink outlines come from the screen pass (post/Woodblock), not from here.
 * Fog is honoured, so distance pales toward the station's horizon colour.
 */

export interface PrintOpts {
  color: string;
  /** Colour of faces turned from the light (default: the colour, darker and toward indigo). */
  shade?: string;
  /** Woodgrain lines in the colour, 0..1. */
  grain?: number;
  /** Which way the grain runs, in the object's frame. */
  grainAxis?: 'x' | 'y' | 'z';
  /** Lines per metre across the grain (default 9). */
  grainScale?: number;
  /** Boards: run along `axis`, each `width` across, butt joints every `length`. */
  planks?: { axis: 'x' | 'z'; width: number; length: number };
  /** Bokashi in world height: from the colour at y0 to `color` at y1. */
  fade?: { y0: number; y1: number; color: string };
  /** Roof tiles: rows running down each slope, this far apart (metres), with courses across them. */
  tiles?: number;
  /**
   * Round things printed as he prints the old plum: one grey, wiped to `color` along the underside and
   * the edges turned away (a soft bokashi, no hard line between light and shade).
   */
  wipe?: string;
  /** How much of the key block's line it takes, 0..1 (default 1): less for small crowded parts, which it would black out. */
  line?: number;
  side?: THREE.Side;
}

/** The light all prints share: world direction toward the sun (set by the theme). */
export const PRINT_LIGHT = { value: new THREE.Vector3(0.4, 0.8, 0.45).normalize() };

const vertex = /* glsl */ `
  varying vec3 vW;
  varying vec3 vO;
  varying vec3 vN;
  #include <fog_pars_vertex>
  void main() {
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = m * instanceMatrix;
    #endif
    vec4 w = m * vec4(position, 1.0);
    vW = w.xyz;
    vO = position;
    vN = normalize(mat3(m) * normal);
    vec4 mvPosition = viewMatrix * w;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uShade;
  uniform vec3 uLight;
  uniform float uGrain;
  uniform int uGrainAxis;
  uniform float uGrainScale;
  uniform vec4 uPlank;      // axis (0 x, 1 z), width, length, on
  uniform vec3 uFadeColor;
  uniform vec3 uFade;       // y0, y1, on
  uniform float uTiles;
  uniform vec4 uWipe;       // colour, on
  uniform float uLine;
  varying vec3 vW;
  varying vec3 vO;
  varying vec3 vN;
  #include <fog_pars_fragment>

  float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
  }

  void main() {
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    // Two blocks: lit and shaded, with only a narrow step between them.
    float lit = smoothstep(0.02, 0.08, dot(n, uLight));
    vec3 col = mix(uShade, uColor, lit);

    if (uWipe.w > 0.5) {
      vec3 toEye = normalize(cameraPosition - vW);
      float turned = 1.0 - abs(dot(n, toEye));
      float rough = vnoise(vec2(vW.x + vW.z, vW.y) * 5.0) - 0.5;
      // The underside's block has a cut edge, ragged as bark; only below it is the colour wiped.
      float dy = n.y + 0.35 * rough;
      float under = 0.62 * smoothstep(-0.2, -0.26, dy) + 0.33 * smoothstep(-0.3, -0.8, dy);
      col = mix(uColor, uWipe.rgb, clamp(under + 0.35 * smoothstep(0.72, 0.8, turned + 0.2 * rough), 0.0, 1.0));
      // Old bark: scales and scars cut dark into the grey, longer than they are wide.
      vec2 q = vec2(vW.x * 0.8 + vW.z * 0.6, vW.y + 0.3 * vW.x);
      float scar = vnoise(q * vec2(9.0, 4.0) + 3.0) * 0.65 + vnoise(q * vec2(21.0, 9.0)) * 0.35;
      float sw = fwidth(scar);
      float fine = 1.0 - smoothstep(0.08, 0.25, sw);
      col = mix(col, uWipe.rgb, 0.55 * smoothstep(0.66 - sw, 0.66 + sw, scar) * fine);
    }

    if (uFade.z > 0.5) {
      float t = smoothstep(uFade.x, uFade.y, vW.y);
      col = mix(uFadeColor, col, t);
    }

    // Boards: across-board coordinate a, along-board b (world, so boards line up across slabs).
    float seam = 0.0;
    float boardTone = 0.0;
    vec2 grainUV = vec2(0.0);
    if (uPlank.w > 0.5) {
      vec2 p = uPlank.x < 0.5 ? vW.zx : vW.xz; // (across, along)
      float a = p.x / uPlank.y;
      float row = floor(a);
      float b = p.y / uPlank.z + hash11(row * 7.13) ;
      float joint = floor(b);
      float fa = fract(a), fb = fract(b);
      float wa = fwidth(a), wb = fwidth(b);
      // The seams are cut in the key block: an even ink line, a little wider than a crack.
      float sa = 1.0 - smoothstep(max(wa * 0.8, 0.03), max(wa * 1.8, 0.045), min(fa, 1.0 - fa));
      float sb = 1.0 - smoothstep(max(wb * 0.8, 0.006), max(wb * 1.8, 0.009), min(fb, 1.0 - fb));
      // Only on the boards' faces, not their sides.
      float up = smoothstep(0.6, 0.9, abs(n.y));
      seam = max(sa, sb) * up * (1.0 - smoothstep(0.25, 0.6, wa));
      // Two blocks of wood colour, no more: each board printed from one or the other.
      boardTone = (step(0.5, hash12(vec2(row, joint))) - 0.5) * up;
      grainUV = vec2(p.y * 0.6, (row + fa) * 1.0);
    }
    col *= 1.0 + boardTone * 0.3;

    if (uGrain > 0.0) {
      vec2 g = uPlank.w > 0.5 ? grainUV : (uGrainAxis == 0 ? vO.yz : uGrainAxis == 1 ? vO.xz : vO.xy).yx;
      // Lines across the grain, wandering slowly along it.
      float along = g.x;
      float across = g.y * uGrainScale + vnoise(vec2(along * 0.7, g.y * 1.3)) * 2.2 + vnoise(vec2(along * 3.1, g.y * 6.0)) * 0.35;
      float f = fract(across);
      float w = fwidth(across);
      float line = 1.0 - smoothstep(0.0, max(w * 1.5, 0.08), abs(f - 0.5) - 0.3);
      line *= 1.0 - smoothstep(0.35, 0.8, w);
      col *= 1.0 - line * uGrain * 0.22;
    }
    col = mix(col, vec3(0.012, 0.014, 0.026), seam * 0.9);

    if (uTiles > 0.0) {
      // Rows of round tiles down the slope: across-slope coordinate from the slope's own heading.
      vec2 down = n.xz;
      float lenD = length(down);
      if (lenD > 0.05) {
        down /= lenD;
        float across = dot(vW.xz, vec2(-down.y, down.x)) / uTiles;
        float f = fract(across);
        float w = fwidth(across);
        // Each row: a rounded tile, light on one flank, a dark joint between rows.
        float joint = 1.0 - smoothstep(0.0, max(w * 1.3, 0.06), min(f, 1.0 - f));
        float roundness = sin(f * 3.14159);
        float course = fract(vW.y / (uTiles * 0.9));
        float cw = fwidth(vW.y / (uTiles * 0.9));
        float courseLine = 1.0 - smoothstep(0.0, max(cw * 1.2, 0.05), min(course, 1.0 - course));
        float fade = 1.0 - smoothstep(0.3, 0.7, w);
        col *= mix(1.0, 0.86 + 0.2 * roundness, fade);
        col = mix(col, col * 0.45, max(joint, courseLine * 0.6) * fade);
      }
    }

    // (post/Woodblock reads the picture's alpha as how much ink may lie there.)
    gl_FragColor = vec4(col, mix(0.35, 1.0, uLine));
    #include <fog_fragment>
  }
`;

function wipeOf(color?: string) {
  const w = new THREE.Color(color ?? '#000000');
  return new THREE.Vector4(w.r, w.g, w.b, color ? 1 : 0);
}

const cache = new Map<string, THREE.ShaderMaterial>();
const _c = new THREE.Color();

/** Shaded colour by default: darker, and a little toward the print's indigo. */
function defaultShade(color: string) {
  return new THREE.Color(color).lerp(_c.set('#24304a'), 0.28).multiplyScalar(0.72);
}

/** A print surface (shared and cached by its options; do not dispose). */
export function printMaterial(opts: PrintOpts): THREE.ShaderMaterial {
  const key = JSON.stringify(opts);
  const hit = cache.get(key);
  if (hit) return hit;
  const axis = { x: 0, y: 1, z: 2 }[opts.grainAxis ?? 'x'];
  const m = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    fog: true,
    side: opts.side ?? THREE.FrontSide,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uColor: { value: new THREE.Color(opts.color) },
        uShade: { value: opts.shade ? new THREE.Color(opts.shade) : defaultShade(opts.color) },
        uGrain: { value: opts.grain ?? 0 },
        uGrainAxis: { value: axis },
        uGrainScale: { value: opts.grainScale ?? 9 },
        // (Vector4() is (0, 0, 0, 1): its w would switch the boards on.)
        uPlank: { value: opts.planks ? new THREE.Vector4(opts.planks.axis === 'x' ? 0 : 1, opts.planks.width, opts.planks.length, 1) : new THREE.Vector4(0, 0, 0, 0) },
        uFadeColor: { value: new THREE.Color(opts.fade?.color ?? '#000000') },
        uTiles: { value: opts.tiles ?? 0 },
        uWipe: { value: wipeOf(opts.wipe) },
        uLine: { value: opts.line ?? 1 },
        uFade: { value: new THREE.Vector3(opts.fade?.y0 ?? 0, opts.fade?.y1 ?? 1, opts.fade ? 1 : 0) },
      },
    ]),
  });
  // Shared by reference, so the theme can turn the sun for every print at once.
  m.uniforms.uLight = PRINT_LIGHT;
  cache.set(key, m);
  return m;
}
