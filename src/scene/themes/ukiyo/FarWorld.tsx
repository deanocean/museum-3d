import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Vec2 } from "../../../content/types";
import { LOOK } from "./look";
import { HULLS, HULL_PITCH, SEA_CLOCK, swellGlsl } from "./swell";

/**
 * The far world: sky, open sea and Mount Fuji travel with the visitor (all
 * inside the camera's 80 m far plane), so they read as infinitely far.
 * Every colour is a printed one: flat blocks wiped into each other (bokashi).
 */

/** Sea level, below the deck tops (0). */
export const SEA = -0.6;

const noise = /* glsl */ `
  float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
  }
`;

// ---------------------------------------------------------------------------
// Sky: three blocks of colour wiped into one another, and Hokusai's mackerel clouds.

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const skyFragment = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform float uClouds;
  uniform vec3 uCloud;
  uniform float uStorm;
  uniform vec2 uDrift;
  varying vec3 vDir;
  ${noise}

  // Mackerel clouds, as in Red Fuji: small flakes laid in loose rows, gathered in drifts with open sky between.
  // Each flake is a lens of a few puffs (fatter in the middle, tapering, scalloped on top), torn at the ends.
  const float CIRCLE = 92.0;
  float flakes(vec2 p, float thin) {
    // p: east-west, north-south on a plane overhead, in flake rows.
    float k = 0.0;
    float ang0 = p.x / CIRCLE * 6.28318;
    vec2 ring0 = vec2(cos(ang0), sin(ang0)) * (CIRCLE / 6.28318);
    // Drifts: a slow noise taken round the sky (seamless), sloping a little, decides where flakes gather.
    float drift = vnoise(ring0 * 0.11 + vec2(p.y * 0.09, p.y * 0.05)) * 0.65 + vnoise(ring0 * 0.31 - p.y * 0.17) * 0.35;
    // Left of the mountain the drifts close up, bank over bank, as on the sheet.
    // (By the true bearing, and gone again before due west, where the azimuth jumps.)
    float bearing = atan(vDir.z, vDir.x);
    float left = smoothstep(-1.15, -1.45, bearing) * smoothstep(-3.0, -2.5, bearing);
    float gather = max(smoothstep(0.4, 0.62, drift), left * smoothstep(0.16, 0.42, drift));
    for (int o = 0; o < 2; o++) {
      vec2 q = p + vec2(float(o) * 0.37, float(o) * 0.5);
      float row = floor(q.y);
      float fy = fract(q.y);
      // A whole number of flakes round the sky in every row, so the dome has no seam.
      float n = floor(CIRCLE / (1.8 + 2.6 * hash11(row * 1.9 + float(o) * 5.0)));
      float per = CIRCLE / n;
      float x = q.x + hash11(row * 3.7 + float(o)) * CIRCLE;
      float cell = mod(floor(x / per), n);
      float fx = fract(x / per);
      float r = hash12(vec2(cell, row + float(o) * 17.0));
      float r2 = hash12(vec2(cell * 1.3 + 4.0, row * 0.7 + float(o)));
      float len = 0.45 + 0.52 * r;
      float start = 0.5 * (1.0 - len) + (r2 - 0.5) * (1.0 - len) * 0.8;
      // Ragged edges from noise taken round a circle, so it too closes without a seam.
      float ang = x / CIRCLE * 6.28318;
      vec2 ring = vec2(cos(ang), sin(ang)) * (CIRCLE / 6.28318);
      float rag = vnoise(ring * 5.0 + q.y * vec2(5.0, 3.0)) * 0.45 + vnoise(ring * 23.0 + q.y * vec2(9.0, 7.0)) * 0.3;
      float u = clamp((fx - start) / len, 0.0, 1.0);
      float inX = smoothstep(start - 0.008, start + 0.008, fx + (rag - 0.35) * 0.3) * (1.0 - smoothstep(start + len - 0.008, start + len + 0.008, fx - (rag - 0.35) * 0.3));
      // Lens and puffs: thickest a little off-centre, a scallop of 2 to 4 puffs along the top.
      float puffs = 3.0 + floor(r2 * 5.0);
      float lens = pow(sin(3.14159 * pow(u, 0.8 + 0.5 * r2)), 0.6);
      float scallop = 0.75 + 0.25 * abs(sin(u * puffs * 3.14159));
      float th = (1.0 + 0.75 * left * (1.0 - thin)) * (0.13 + 0.15 * hash12(vec2(cell * 2.1, row + 0.5))) * lens * scallop;
      float cy = 0.5 + (hash12(vec2(cell * 0.7, row * 2.3)) - 0.5) * 0.35;
      float dy = fy - cy;
      // Flat underneath, rounded above.
      float inY = 1.0 - smoothstep(th - 0.012, th + 0.012, (dy < 0.0 ? -dy * 1.6 : dy) + (rag - 0.35) * 0.12);
      float keep = step(0.25 + 0.2 * float(o) + 0.35 * thin + 0.6 * (1.0 - gather), hash12(vec2(cell + 0.37, row * 1.7 + float(o))));
      k = max(k, inX * inY * keep);
    }
    return k;
  }

  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;
    // Overhead the block is dark and flat; it lightens into the middle band, and is wiped pale just above the horizon.
    vec3 col = mix(uMid, uTop, smoothstep(0.16, 0.62, y));
    col = mix(uHorizon, col, smoothstep(0.0, 0.2, y));
    // The shower's cloud: the black block across the top of the sheet, wiped down in soft uneven tongues.
    if (uStorm > 0.001) {
      float azs = atan(d.z, d.x);
      vec2 ringS = vec2(cos(azs), sin(azs));
      float lobes = vnoise(ringS * 2.6 + 3.0) * 0.6 + vnoise(ringS * 6.5 + 11.0) * 0.3 + vnoise(ringS * 15.0) * 0.1;
      float low = mix(0.5, 0.24, smoothstep(0.25, 0.75, lobes));
      float black = smoothstep(low - 0.05, low + 0.16, y);
      col = mix(col, vec3(0.012, 0.012, 0.017), black * uStorm * 0.96);
      // The block's grain, level streaks in the wiped grey.
      float g = vnoise(vec2(azs * 9.0, y * 160.0));
      col *= 1.0 - uStorm * 0.1 * smoothstep(0.55, 0.8, g);
    }
    // Flakes laid on the dome: always level on screen, whichever way one looks; rows close up toward the
    // horizon. The seam of the azimuth lies due south, behind the gatehouse.
    if (uClouds > 0.001 && y > 0.01) {
      float elev = degrees(asin(clamp(y, 0.0, 1.0)));
      float az = atan(d.z, d.x);
      vec2 p = vec2(az / 6.28318 * CIRCLE + uDrift.x, 27.0 * log(elev + 24.8));
      float band = smoothstep(0.6, 3.0, elev) * (1.0 - smoothstep(15.0, 30.0, elev));
      // Thinner overhead: fewer flakes survive as the sky deepens.
      float thin = smoothstep(12.0, 34.0, elev);
      // (Not fwidth(p.x): the azimuth jumps at the seam.)
      float aa = 1.0 - smoothstep(0.3, 0.7, fwidth(p.y));
      float k = flakes(p, thin) * band * aa * uClouds;
      col = mix(col, uCloud, k);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// Sea: Prussian blue, darkest at the horizon, drawn with rows of small scalloped wave lines.

export const seaVertex = /* glsl */ `
  uniform float uTime;
  uniform float uSwell;
  uniform mat4 uToLocal;
  uniform mat4 uFromLocal;
  uniform vec3 uEye;
  varying vec3 vW;
  varying vec2 vP;      // room-local plan of the still sea under this point
  varying float vRim;
  ${swellGlsl}

  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = (uToLocal * vec4(w.x, 0.0, w.z, 1.0)).xz;
    vRim = 0.0;
    if (uSwell > 0.5) {
      // Flat again at the rim, so the horizon line stays clean.
      vRim = 1.0 - smoothstep(60.0, 73.0, length(w.xz - uEye.xz));
      w.xyz += mat3(uFromLocal) * swell(vP, uTime) * vRim;
    }
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
export const seaFragment = /* glsl */ `
  uniform vec3 uNear;
  uniform vec3 uFar;
  uniform vec3 uFoam;
  uniform vec3 uInk;
  uniform vec3 uEye;
  uniform float uTime;
  uniform float uSwell;
  uniform float uStorm;
  uniform mat4 uToLocal;
  uniform vec4 uHulls[2];  // the empty boats: place, heading, floor
  uniform float uHullPitch[2];
  uniform float uRow;      // metres between rows of waves
  uniform float uFarDist;  // where the blue is deepest
  varying vec3 vW;
  varying vec2 vP;
  varying float vRim;
  ${noise}
  ${swellGlsl}

  // Distance (in rows) to the nearest scalloped line: rows along x, each a chain of shallow arcs.
  float waves(vec2 p, float t, out float crest, out float side) {
    float row = floor(p.y);
    float best = 1.0;
    crest = 0.0;
    side = 1.0;
    for (int k = -1; k <= 1; k++) {
      float r = row + float(k);
      float per = 1.6 + 0.6 * hash11(r * 1.7);
      float x = p.x / per + hash11(r * 9.1) * 7.0 + t * (0.04 + 0.03 * hash11(r));
      float fx = fract(x);
      float arc = 0.32 * sqrt(max(fx * (1.0 - fx), 0.0)) * 2.0;
      float ly = r + 0.5 - arc * (0.7 + 0.3 * hash12(vec2(r, floor(x))));
      float dy = abs(p.y - ly);
      // Only part of each arc is cut: lines break off, as on the block.
      float cut = step(0.32, hash12(vec2(floor(x), r * 3.3)));
      if (cut > 0.5 && dy < best) {
        best = dy;
        side = p.y - ly;
        crest = smoothstep(0.1, 0.0, abs(fx - 0.5)) * step(0.93, hash12(vec2(floor(x) + 0.5, r))) * 0.6;
      }
    }
    return best;
  }

  // Claws of foam along a crest: how far (metres) the white reaches at a (metres along the crest).
  // Each claw hooks to one side and comes to a point; small ones grow between the big.
  float claws(float a, float size, float seed) {
    float x = a / size + 0.35 * vnoise(vec2(a * 0.6 / size, seed));
    float i = floor(x), f = fract(x);
    float L = 0.45 + 0.55 * hash12(vec2(i, seed));
    float tip = 0.3 + 0.4 * hash12(vec2(i + 0.5, seed));
    float s = f < tip ? f / tip : (1.0 - f) / (1.0 - tip);
    return L * s * s;
  }

  // Raindrops on the water: a small ring in each cell, opening and gone.
  float rainRings(vec2 q, float t) {
    float k = 0.0;
    for (int o = 0; o < 2; o++) {
      vec2 c = q / 0.62 + float(o) * vec2(3.7, 8.1);
      vec2 i = floor(c), f = fract(c) - 0.5;
      float r1 = hash12(i + float(o) * 11.0);
      float life = fract(t * 1.3 + r1 * 7.0);
      float seed = hash12(i + floor(t * 1.3 + r1 * 7.0) * 1.7);
      vec2 at = (vec2(seed, fract(seed * 7.3)) - 0.5) * 0.4;
      float R = 0.03 + 0.26 * life;
      float d = abs(length(f - at) - R);
      float w = fwidth(c.y) + 0.012;
      k = max(k, (1.0 - smoothstep(w * 0.6, w * 1.4, d)) * (1.0 - life) * step(0.35, seed) * (1.0 - smoothstep(0.1, 0.3, w)));
    }
    return k;
  }

  // Inside a boat's planks (its plan: pointed at the bow, -z of its own frame, square at the stern)?
  bool inHull(vec2 p, float y) {
    for (int i = 0; i < 2; i++) {
      vec2 d = p - uHulls[i].xy;
      float c = cos(uHulls[i].z), s = sin(uHulls[i].z);
      vec2 b = vec2(d.x * c - d.y * s, d.x * s + d.y * c);
      float t = (4.3 - b.y) / 8.6;
      if (t < 0.01 || t > 1.02) continue;
      float half_ = 0.95 * (1.0 - pow(clamp((t - 0.45) / 0.55, 0.0, 1.0), 2.1)) * (0.72 + 0.28 * smoothstep(0.0, 0.3, t));
      if (y < uHulls[i].w - b.y * uHullPitch[i]) continue;
      if (abs(b.x) < half_ * 0.85) return true;
    }
    return false;
  }

  void main() {
    if (uSwell > 0.5 && inHull((uToLocal * vec4(vW, 1.0)).xz, vW.y)) discard;
    vec2 q = vP;
    float dist = length(vW.xz - uEye.xz);
    // Two blocks of blue, wiped deeper toward the horizon: the darker for the troughs, the lighter for each wave's face.
    float far = smoothstep(4.0, uFarDist, dist);
    vec3 deep = mix(uNear * 0.78, uFar, far);
    vec3 face = mix(uNear * 1.1, mix(uFar, uNear, 0.35), far);
    vec2 p = vec2(vW.x, vW.z / uRow);
    // Waves turn the same way everywhere: rows run east-west.
    float crest, side;
    float dRow = waves(vec2(p.x, p.y), uTime, crest, side);
    float w = fwidth(p.y);
    float fade = 1.0 - smoothstep(0.12, 0.35, w);
    // The face: a band on the near side of each cut line (toward the viewer's south), its far edge hard.
    float band = (1.0 - smoothstep(0.3 - w, 0.3 + w, side)) * step(0.0, side) * fade;
    vec3 col = mix(deep, face, band);
    float ink = (1.0 - smoothstep(w * 0.7, w * 1.7 + 0.015, dRow)) * fade;
    col = mix(col, uInk, ink * mix(0.9, 0.5, far));
    // Only now and then a crest is cut white.
    col = mix(col, uFoam, crest * ink);

    if (uSwell > 0.5) {
      vec4 sw = swWave(q, uTime);
      float a = sw.z * vRim;
      float big = smoothstep(0.7, 2.0, a);
      if (big > 0.0) {
        float u = sw.y;
        float h = swProfile(u);
        bool front = u > 0.6;
        float along = sw.w;
        float seed = sw.x * 3.7;
        // Metres down the slope from the crest.
        float down = front ? (u - 0.6) * 27.0 : (0.6 - u) * 27.0;
        float aw = fwidth(along);

        // The body: deep blue, ribbed with paler stripes that sweep up the hollow and bend over with the crest.
        vec3 body = mix(uNear * 0.62, uNear * 0.9, smoothstep(0.0, 0.8, h));
        float bend = along + (front ? 1.0 : 0.6) * 2.6 * h * h + 0.6 * vnoise(vec2(along * 0.25, seed));
        float per = 1.5;
        float sx = bend / per + 1.3 * vnoise(vec2(bend * 0.3, seed + 4.0));
        float sf = fract(sx);
        float swd = fwidth(sx);
        float si = floor(sx);
        // Each stripe swells in the hollow and is wiped out at its ends.
        float wide = (0.05 + 0.4 * hash12(vec2(si, seed))) * smoothstep(0.02, 0.3, h) * (1.0 - 0.45 * smoothstep(0.55, 1.0, h)) * smoothstep(1.4, 2.8, a) * smoothstep(0.6, 1.8, a * h);
        float stripe = 1.0 - smoothstep(wide - swd, wide + swd, abs(sf - 0.5) * 1.0);
        float sLine = 1.0 - smoothstep(swd * 0.8, swd * 1.8, abs(abs(sf - 0.5) - wide));
        float sFade = 1.0 - smoothstep(0.25, 0.6, swd);
        vec3 pale = mix(uNear * 1.55, vec3(0.62, 0.74, 0.8), 0.45);
        body = mix(body, pale, stripe * sFade * (front ? 0.95 : 0.55));
        body = mix(body, uInk, sLine * sFade * smoothstep(0.02, 0.06, wide) * 0.55);
        body = mix(body, mix(uNear * 0.62, pale, 0.4), (1.0 - sFade) * 0.6);
        col = mix(col, body, big * smoothstep(0.03, 0.12, h));

        // Foam: the lip's white, clawed down the front, only a narrow scalloped edge behind.
        float grow = smoothstep(1.7, 4.5, a);
        // In some places only a scalloped edge, in others a great claw; every finger bends to one side as it falls.
        float runs = smoothstep(0.3, 0.75, vnoise(vec2(along * 0.17, seed + 1.7)));
        float hook = along - 0.16 * down * down;
        float reach = front
          ? grow * (0.3 + (0.5 + 3.4 * runs) * claws(hook, 2.5, seed) + (0.35 + 1.1 * runs) * claws(hook + 5.0, 0.85, seed + 3.0) + 0.4 * claws(hook * 1.0 - 0.3 * down, 0.3, seed + 6.0))
          : grow * (0.25 + 0.55 * claws(along, 1.1, seed + 9.0));
        float dw = max(fwidth(down), 0.015);
        float edge = down - reach;
        float foam = (1.0 - smoothstep(-dw, dw, edge)) * step(0.02, reach);
        // A pale-blue shadow line inside the white, following its claws; ink round the whole.
        float inner = (1.0 - smoothstep(dw * 0.7, dw * 1.6, abs(edge + 0.16 + 0.22 * reach))) * step(0.5, reach) * (1.0 - smoothstep(0.05, 0.14, dw));
        float line = (1.0 - smoothstep(dw * 0.8, dw * 1.8, abs(edge))) * step(0.05, reach) * (1.0 - smoothstep(0.1, 0.4, dw));
        // Flecks torn off the claws, printed on the hollow below them.
        vec2 fc = vec2(along, down) / 0.42;
        vec2 fi = floor(fc), ff = fract(fc) - 0.5;
        float fr = hash12(fi + seed);
        vec2 fo = (vec2(hash12(fi + 2.1), hash12(fi + 5.3)) - 0.5) * 0.5;
        float fleckOn = step(0.62, fr) * step(0.0, edge) * (1.0 - smoothstep(0.2, 1.7 * grow + 0.2, edge)) * (front ? 1.0 : 0.0);
        float fw = max(length(vec2(aw, dw)) / 0.42, 0.02);
        float fleck = (1.0 - smoothstep(0.1 + 0.14 * fr - fw, 0.1 + 0.14 * fr + fw, length(ff - fo))) * fleckOn * (1.0 - smoothstep(0.35, 0.9, fw));
        col = mix(col, uInk, line * big);
        col = mix(col, uFoam, max(foam, fleck) * big);
        col = mix(col, vec3(0.52, 0.66, 0.76), inner * foam * big * 0.8);
      }
    }

    if (uStorm > 0.01) {
      col = mix(col, mix(uFoam, uFar, 0.35), rainRings(vP, uTime) * uStorm * 0.75);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function seaMaterial(opts: {
  near: string;
  far: string;
  row: number;
  farDist: number;
  swell?: boolean;
}) {
  return new THREE.ShaderMaterial({
    vertexShader: seaVertex,
    fragmentShader: seaFragment,
    uniforms: {
      uNear: { value: new THREE.Color(opts.near) },
      uFar: { value: new THREE.Color(opts.far) },
      uFoam: { value: new THREE.Color("#f1ecdf") },
      uInk: { value: new THREE.Color("#12254a") },
      uEye: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uHulls: HULLS,
      uHullPitch: HULL_PITCH,
      uRow: { value: opts.row },
      uFarDist: { value: opts.farDist },
      uSwell: { value: opts.swell ? 1 : 0 },
      uStorm: LOOK.storm,
      uToLocal: { value: new THREE.Matrix4() },
      uFromLocal: { value: new THREE.Matrix4() },
    },
  });
}

// ---------------------------------------------------------------------------
// Fuji: a concave cone, a deep south face (flattened, as it is always seen from the south), coloured in the shader.

const fujiVertex = /* glsl */ `
  varying vec3 vO;
  void main() {
    vO = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const fujiFragment = /* glsl */ `
  uniform float uRed;
  uniform float uStorm;
  uniform vec2 uSize; // radius, height in metres
  uniform vec3 uMist;
  varying vec3 vO;
  ${noise}

  void main() {
    float h = clamp(vO.y, 0.0, 1.0);
    float r = length(vO.xz);
    float az = atan(vO.x, vO.z);
    float ns = vnoise(vec2(az * 6.0, h * 3.0));

    // Red Fuji: vermilion low, red-brown higher, near black-brown at the summit; the wood grain shows through.
    vec3 red = mix(vec3(0.56, 0.15, 0.09), vec3(0.45, 0.1, 0.06), smoothstep(0.18, 0.5, h));
    red = mix(red, vec3(0.13, 0.045, 0.025), smoothstep(0.45, 0.78, h));
    red = mix(red, vec3(0.045, 0.025, 0.02), smoothstep(0.78, 0.96, h));
    // The forest at its foot: deep blue-green, wiped up into the red, pale jade at the very bottom.
    float forestTop = 0.2 + 0.05 * ns;
    float forest = 1.0 - smoothstep(forestTop - 0.1, forestTop + 0.06, h);
    vec3 green = mix(vec3(0.16, 0.34, 0.27), vec3(0.03, 0.09, 0.085), smoothstep(0.0, 0.1, h));
    red = mix(red, green, forest);
    // Trees: small dark spikes, packed in the forest and scattering up the slope.
    vec2 m = vec2(az * max(r, 0.05) * uSize.x / 0.5, h * uSize.y / 0.42);
    vec2 cell = floor(m);
    vec2 f = fract(m);
    f += (vec2(hash12(cell), hash12(cell + 3.1)) - 0.5) * vec2(0.6, 0.5);
    float sz = 0.55 + 0.45 * hash12(cell + 9.2);
    vec2 g = (f - vec2(0.5, 0.1)) / sz;
    float tri = step(abs(g.x) * 2.6, 1.0 - g.y) * step(0.0, g.y) * step(g.y, 1.0);
    float dens = (1.0 - smoothstep(forestTop - 0.14, forestTop + 0.1, h)) * 0.85 + 0.18 * (1.0 - smoothstep(forestTop, forestTop + 0.2, h));
    float trees = tri * step(hash12(cell + 7.7), dens) * smoothstep(0.0, 0.03, h);
    float aa = 1.0 - smoothstep(0.35, 0.8, fwidth(m.y));
    red = mix(red, vec3(0.02, 0.06, 0.07), trees * aa * 0.9);

    // Blue-grey Fuji (the other prints): pale, darkening upward.
    vec3 blue = mix(vec3(0.33, 0.43, 0.55), vec3(0.09, 0.16, 0.3), smoothstep(0.15, 0.85, h));
    vec3 col = mix(blue, red, uRed);

    // Snow: the crater rim, and runnels down the gullies, each wandering, pointed at its lower end; a few fork.
    float N = 44.0;
    float a = az / 6.28318 * N + (vnoise(vec2(az * 3.0, h * 7.0)) - 0.5) * 0.5;
    float ci = floor(a);
    float fa = fract(a) - 0.5 - (hash11(ci * 1.3) - 0.5) * 0.6;
    float len = mix(0.05, 0.46, pow(hash11(ci * 7.1 + 2.0), 1.6)) * mix(1.3, 1.0, uRed);
    float t = (h - (0.985 - len)) / len;
    float width = (0.12 + 0.7 * t * t + 0.16 * hash11(ci * 5.3)) * (0.6 + 0.8 * vnoise(vec2(ci * 3.0, h * 24.0)));
    float streak = step(0.0, t) * (1.0 - smoothstep(width * 0.42, width * 0.5, abs(fa)));
    float fork = step(0.35, hash11(ci + 0.7)) * step(0.25, t) * (1.0 - smoothstep(0.03, 0.045, abs(fa - 0.32 * (1.0 - t) * (hash11(ci + 4.0) - 0.5) * 2.0)));
    float cap = step(0.972 - 0.02 * vnoise(vec2(az * 26.0, 1.0)), h);
    float snow = max(max(streak, fork), cap);
    col = mix(col, mix(vec3(0.92, 0.9, 0.84), vec3(0.95, 0.95, 0.96), 1.0 - uRed), snow);

    // In the shower only its shadow is left, one flat ink-blue.
    col = mix(col, mix(uMist, vec3(0.045, 0.085, 0.14), 0.72 + 0.1 * snow * -1.0), uStorm);

    // Its foot dissolves into the horizon's haze (the pale bokashi along the print's lower edge).
    col = mix(uMist, col, smoothstep(0.0, 0.09, h + 0.03 * ns));

    // Wood grain of the block, faint horizontal lines across the mountain.
    float gr = fract(h * uSize.y * 1.6 + vnoise(vec2(az * 30.0, h * 8.0)) * 1.4);
    col *= 1.0 - 0.06 * smoothstep(0.45, 0.5, gr) * (1.0 - smoothstep(0.5, 0.6, gr));
    gl_FragColor = vec4(col, 1.0);
  }
`;

function fujiGeometry() {
  // Concave flanks rising to a small flat crater; radius 1, height 1.
  const pts: THREE.Vector2[] = [];
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const y = i / n;
    const r = 0.045 + 0.955 * (0.36 * (1 - y) + 0.64 * Math.pow(1 - y, 2.3));
    pts.push(new THREE.Vector2(r, y * 0.985));
  }
  pts.push(new THREE.Vector2(0.018, 0.994), new THREE.Vector2(0, 0.985));
  const g = new THREE.LatheGeometry(pts, 128);
  // The rim is not level: a peak either side of a notch, as he cuts it.
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 0.93) continue;
    const x = p.getX(i) / 0.05;
    p.setY(i, y + ((y - 0.93) / 0.055) * (0.014 * Math.cos(x * 4.2 + 0.7) - 0.012 * x));
  }
  p.needsUpdate = true;
  return g;
}

// ---------------------------------------------------------------------------

/** Mount Fuji at full scale (the Red Fuji view): peak height and base radius, metres, at this distance. */
/** `foot`: its base sits exactly on the sea's horizon line as seen from eye height (the sea ends 76 m out). */
const FUJI = {
  distance: 50,
  height: 23.5,
  radius: 50,
  bearing: 0.3,
  foot: 1.6 - (1.6 - SEA) * (50 / 76),
};

export function FarWorld({ eye }: { eye: React.RefObject<Vec2> }) {
  const dome = useRef<THREE.Group>(null);
  const fuji = useRef<THREE.Mesh>(null);
  const sky = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        uniforms: {
          uTop: { value: LOOK.top },
          uMid: { value: LOOK.mid },
          uHorizon: { value: LOOK.horizon },
          uClouds: LOOK.clouds,
          uCloud: { value: new THREE.Color("#f2ecd8") },
          uStorm: LOOK.storm,
          uDrift: { value: new THREE.Vector2() },
        },
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  const sea = useMemo(
    () =>
      seaMaterial({
        near: "#2c62a0",
        far: "#0f2f63",
        row: 1.05,
        farDist: 60,
        swell: true,
      }),
    [],
  );
  const fujiMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: fujiVertex,
        fragmentShader: fujiFragment,
        uniforms: {
          uRed: LOOK.fujiRed,
          uStorm: LOOK.storm,
          uSize: { value: new THREE.Vector2(FUJI.radius, FUJI.height) },
          uMist: { value: LOOK.horizon },
        },
        fog: false,
      }),
    [],
  );
  const fujiGeo = useMemo(fujiGeometry, []);
  useEffect(
    () => () => [sky, sea, fujiMat, fujiGeo].forEach((m) => m.dispose()),
    [sky, sea, fujiMat, fujiGeo],
  );

  useFrame(({ camera }, dt) => {
    const g = dome.current;
    if (g) g.position.set(eye.current[0], 0, eye.current[1]);
    // World to the room's plan, for the rollers (the room group is the dome's parent).
    if (g?.parent) {
      (sea.uniforms.uFromLocal.value as THREE.Matrix4).copy(g.parent.matrixWorld);
      (sea.uniforms.uToLocal.value as THREE.Matrix4)
        .copy(g.parent.matrixWorld)
        .invert();
    }
    // Each station's own water: Prussian blue, the river's green in the shower.
    sea.uniforms.uNear.value.copy(LOOK.seaNear);
    sea.uniforms.uFar.value.copy(LOOK.seaFar);
    sea.uniforms.uEye.value.copy(camera.position);
    SEA_CLOCK.t += dt;
    sea.uniforms.uTime.value = SEA_CLOCK.t;
    const drift = sky.uniforms.uDrift.value as THREE.Vector2;
    drift.x = (drift.x + dt * 0.02) % 56;
    const f = fuji.current;
    if (f) {
      // Scaled about its foot on the horizon, keeping its distance.
      const s = LOOK.fujiScale;
      // Nearly flat front to back: it is always seen from the same side, and a deep cone reached into the plum island.
      f.scale.set(FUJI.radius * s, FUJI.height * s, FUJI.radius * s * 0.04);
      fujiMat.uniforms.uSize.value.set(FUJI.radius * s, FUJI.height * s);
    }
  });

  return (
    <group ref={dome} userData={{ bake: "skip" }}>
      <mesh material={sky} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[74, 48, 24]} />
      </mesh>
      {/* Inside the far plane (80 m) and finely divided: sea reaching past the far plane, or one huge fan of
          triangles under the camera, drew over the decks or blacked out the frame. */}
      <mesh
        material={sea}
        rotation-x={-Math.PI / 2}
        position-y={SEA}
        frustumCulled={false}
      >
        <ringGeometry args={[0.01, 76, 320, 150]} />
      </mesh>
      {/* Mount Fuji: north, a little east, always on the horizon. */}
      <mesh
        ref={fuji}
        geometry={fujiGeo}
        material={fujiMat}
        position={[
          Math.sin(FUJI.bearing) * FUJI.distance,
          FUJI.foot,
          -Math.cos(FUJI.bearing) * FUJI.distance,
        ]}
        rotation-y={-FUJI.bearing}
        frustumCulled={false}
      />
    </group>
  );
}
