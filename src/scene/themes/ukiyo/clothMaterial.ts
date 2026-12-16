import * as THREE from 'three';
import type { ClothDesign } from './clothPatterns';

/**
 * One strip of hanging cloth. The strip is a plane hung from its top edge
 * (local y from 0 at the rod down to −len), facing +z (the sea).
 *
 * Shape, in the vertex shader:
 *  - `uPush`: pushed along z by a body walking through — the cloth folds at
 *    the rod and bends most below the contact height, as cloth does when one
 *    leans into it; `uSpread` slides it aside, away from the body;
 *  - the breeze off the sea: slow swells down the hem, a faster ripple across.
 *
 * Light, in the fragment shader: no lamps reach it directly; it is lit by the
 * light on each side of it. The side one looks at shows the dyed cloth in
 * that side's light; the other side's light comes *through* it, tinted by
 * the dye and strongest where the pattern was left undyed — so the cloth
 * ahead glows with whatever lies beyond it: lanterns near the lobby, the
 * sea's blue near the end.
 */

const vertex = /* glsl */ `
  uniform float uLen;
  uniform float uTop;
  uniform float uContact;
  uniform float uPush;
  uniform float uHem;        // the hem's own swing: it trails the push and overshoots as the cloth falls back
  uniform float uContactX;   // where across the strip the body meets it (strip-local x)
  uniform float uSpread;
  uniform float uTime;
  uniform float uWind;
  uniform float uPhase;
  uniform float uLayerZ;
  varying vec2 vLocal;   // strip-local x, height above the floor
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying float vSlope;
  #include <fog_pars_vertex>

  vec3 disp(vec2 p) {
    float v = clamp(-p.y / uLen, 0.0, 1.0);
    float vc = clamp((uTop - uContact) / uLen, 0.15, 0.95);
    // Folds at the rod, bends most down to where the body meets it, then hangs on below.
    float bend = v < vc ? pow(v / vc, 1.7) : 1.0 + (v - vc) / max(1.0 - vc, 0.05) * 0.2;
    // Pushed hardest where the body meets it: the cloth bellies round that spot, its far edge lags behind.
    float dx = p.x - uContactX;
    float belly = mix(0.45, 1.0, exp(-dx * dx / 0.18));
    // Below the contact the hem has a will of its own.
    float hemW = smoothstep(vc * 0.7, 1.0, v);
    float push = mix(uPush * belly, uHem * mix(0.7, 1.0, belly), hemW) * bend;
    vec3 d = vec3(uSpread * bend, 0.0, push);
    // At rest the cloth is never flat: soft folds run down from the rod, opening toward the hem.
    d.z += (0.35 + 0.65 * v) * (0.03 * sin(p.x * 8.5 + uPhase) + 0.012 * sin(p.x * 21.0 + uPhase * 2.7));
    // Pushed cloth gathers into a few soft folds across its width.
    d.z += abs(uPush) * 0.09 * v * sin(p.x * 11.0 + uPhase * 3.0) + abs(uPush - uHem) * 0.12 * v * sin(p.x * 7.0 - uPhase);
    // Pushed, the hem lifts a little: the cloth's length is spent going out, not down.
    d.y += push * push * 0.45 / max(uLen * v + 0.3, 0.3);
    // The breeze: a gust rolls in from the sea every so often; the hem swells slowly, ripples faster.
    float gust = pow(0.5 + 0.5 * sin(uTime * 0.31 - uLayerZ * 0.55 + 1.3), 3.0);
    float amp = uWind * (0.45 + gust);
    float h = pow(v, 1.5);
    d.z += amp * h * (0.7 * sin(uTime * 1.05 + uPhase + p.x * 1.4) + 0.3 * sin(uTime * 2.4 + uPhase * 1.9 - p.x * 4.1));
    d.x += amp * 0.25 * h * sin(uTime * 0.8 + uPhase * 2.3);
    return d;
  }

  void main() {
    vec2 p = position.xy;
    vec3 q = vec3(p, 0.0) + disp(p);
    float e = 0.03;
    vec3 qx = vec3(p + vec2(e, 0.0), 0.0) + disp(p + vec2(e, 0.0));
    vec3 qy = vec3(p + vec2(0.0, e), 0.0) + disp(p + vec2(0.0, e));
    vec3 n = normalize(cross(qx - q, qy - q));
    vLocal = vec2(p.x, uTop + p.y);
    vSlope = n.x;
    vNormalW = normalize(mat3(modelMatrix) * n);
    vec4 w = modelMatrix * vec4(q, 1.0);
    vPosW = w.xyz;
    vec4 mvPosition = viewMatrix * w;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uTile;        // metres per repeat; (0, 0) for a picture
  uniform vec4 uSpan;        // a picture: layer x0, x1, top, bottom (metres)
  uniform float uStripX;
  uniform float uHalfW;
  uniform float uTop;
  uniform float uBottom;
  uniform vec3 uLightSea;    // light on the sea side (+z), at this layer
  uniform vec3 uLightLobby;  // light on the lobby side (−z)
  uniform vec3 uThroughSea;  // what of the sea side's light comes through (the open day, cooled and dimmed by the cloth)
  uniform vec4 uGlowSea;     // a lantern on the sea side: x, height, radius, strength
  uniform vec4 uGlowLobby;
  uniform vec3 uGlowColor;
  uniform float uThin;       // how much light the cloth lets through, 0..1
  uniform vec3 uPlaneN;      // the layer's facing (+z) in world space
  varying vec2 vLocal;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying float vSlope;
  #include <fog_pars_fragment>

  // A lantern behind the cloth: a bright, soft-edged blot; on one's own side, a broad wash.
  float glow(vec4 g, vec2 at) {
    vec2 d = at - g.xy;
    return g.w * (exp(-dot(d, d) / (g.z * g.z)) + 0.25 * exp(-dot(d, d) / (4.0 * g.z * g.z)));
  }
  float wash(vec4 g, vec2 at) {
    vec2 d = at - g.xy;
    return g.w * 0.35 * exp(-dot(d, d) / (5.0 * g.z * g.z));
  }

  void main() {
    vec2 at = vec2(uStripX + vLocal.x, vLocal.y);
    vec2 uv = uTile.x > 0.0
      ? vec2(at.x / uTile.x, at.y / uTile.y)
      : vec2((at.x - uSpan.x) / (uSpan.y - uSpan.x), (at.y - uSpan.w) / (uSpan.z - uSpan.w));
    vec3 dye = texture2D(uMap, uv).rgb;

    // Which side the eye is on: the front face looks to the sea.
    bool seaSide = gl_FrontFacing;
    vec3 near = seaSide ? uLightSea + uGlowColor * wash(uGlowSea, at) : uLightLobby + uGlowColor * wash(uGlowLobby, at);
    vec3 far = seaSide ? uLightLobby + uGlowColor * glow(uGlowLobby, at) : uThroughSea + uGlowColor * glow(uGlowSea, at);

    // Folds catch a little less light where they turn away.
    vec3 n = normalize(vNormalW);
    float facing = abs(dot(n, uPlaneN));
    // Folds turned toward the light (from one side, as from a lantern off to the left) read lighter.
    float fold = clamp(mix(0.55, 1.0, facing * facing) * (1.0 + 1.1 * vSlope), 0.3, 1.3);

    // Through the cloth: tinted by the dye, most where it was left pale.
    float lum = dot(dye, vec3(0.299, 0.587, 0.114));
    float pass = uThin * mix(0.35, 1.0, smoothstep(0.1, 0.75, lum));
    // Hems: the sleeve at the top and the hem at the foot are doubled cloth; the side hems a little too.
    float fromTop = uTop - vLocal.y;
    float fromFoot = vLocal.y - uBottom;
    float edge = uHalfW - abs(vLocal.x);
    float doubled = max(max(1.0 - smoothstep(0.06, 0.075, fromTop), 1.0 - smoothstep(0.025, 0.035, fromFoot)), (1.0 - smoothstep(0.012, 0.02, edge)) * 0.6);
    pass *= 1.0 - doubled * 0.7;
    vec3 col = dye * near * 0.5 * (0.45 + 0.55 * fold) * (1.0 - doubled * 0.12) + dye * mix(dye, vec3(1.0), 0.35) * far * pass * 1.7 * mix(0.8, 1.0, fold);

    gl_FragColor = vec4(col, 1.0);
    #include <fog_fragment>
  }
`;

export interface StripParams {
  design: ClothDesign;
  /** The picture's extent on its layer, [x0, x1, top, bottom] (metres), for a picture design. */
  span: [number, number, number, number];
  stripX: number;
  width: number;
  top: number;
  bottom: number;
  layerZ: number;
  thin: number;
  phase: number;
}

/** A strip's own material (they share one program; each has its own push, spread and light). */
export function clothMaterial(p: StripParams): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    side: THREE.DoubleSide,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uMap: { value: null },
        uTile: { value: new THREE.Vector2(...(p.design.tile ?? [0, 0])) },
        uSpan: { value: new THREE.Vector4(...p.span) },
        uStripX: { value: p.stripX },
        uHalfW: { value: p.width / 2 },
        uLen: { value: p.top - p.bottom },
        uTop: { value: p.top },
        uBottom: { value: p.bottom },
        uContact: { value: 1.15 },
        uPush: { value: 0 },
        uHem: { value: 0 },
        uContactX: { value: 0 },
        uThroughSea: { value: new THREE.Color() },
        uSpread: { value: 0 },
        uTime: { value: 0 },
        uWind: { value: 0.03 },
        uPhase: { value: p.phase },
        uLayerZ: { value: p.layerZ },
        uLightSea: { value: new THREE.Color() },
        uLightLobby: { value: new THREE.Color() },
        uGlowSea: { value: new THREE.Vector4(0, 0, 1, 0) },
        uGlowLobby: { value: new THREE.Vector4(0, 0, 1, 0) },
        uGlowColor: { value: new THREE.Color('#ffb35c') },
        uThin: { value: p.thin },
        uPlaneN: { value: new THREE.Vector3(0, 0, 1) },
      },
    ]),
  });
}

/** Set after creation: UniformsUtils.merge clones values, and a texture must stay shared. */
export function setClothMap(m: THREE.ShaderMaterial, design: ClothDesign) {
  m.uniforms.uMap.value = design.texture;
}
