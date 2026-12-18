import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Vec2 } from "../../../content/types";
import { LOOK } from "./look";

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
    float gather = smoothstep(0.4, 0.66, drift);
    for (int o = 0; o < 2; o++) {
      vec2 q = p + vec2(float(o) * 0.37, float(o) * 0.5);
      float row = floor(q.y);
      float fy = fract(q.y);
      // A whole number of flakes round the sky in every row, so the dome has no seam.
      float n = floor(CIRCLE / (1.1 + 1.6 * hash11(row * 1.9 + float(o) * 5.0)));
      float per = CIRCLE / n;
      float x = q.x + hash11(row * 3.7 + float(o)) * CIRCLE;
      float cell = mod(floor(x / per), n);
      float fx = fract(x / per);
      float r = hash12(vec2(cell, row + float(o) * 17.0));
      float r2 = hash12(vec2(cell * 1.3 + 4.0, row * 0.7 + float(o)));
      float len = 0.35 + 0.6 * r;
      float start = 0.5 * (1.0 - len) + (r2 - 0.5) * (1.0 - len) * 0.8;
      // Ragged edges from noise taken round a circle, so it too closes without a seam.
      float ang = x / CIRCLE * 6.28318;
      vec2 ring = vec2(cos(ang), sin(ang)) * (CIRCLE / 6.28318);
      float rag = vnoise(ring * 5.0 + q.y * vec2(5.0, 3.0)) * 0.45 + vnoise(ring * 23.0 + q.y * vec2(9.0, 7.0)) * 0.3;
      float u = clamp((fx - start) / len, 0.0, 1.0);
      float inX = smoothstep(start - 0.008, start + 0.008, fx + (rag - 0.35) * 0.3) * (1.0 - smoothstep(start + len - 0.008, start + len + 0.008, fx - (rag - 0.35) * 0.3));
      // Lens and puffs: thickest a little off-centre, a scallop of 2 to 4 puffs along the top.
      float puffs = 2.0 + floor(r2 * 3.0);
      float lens = pow(sin(3.14159 * pow(u, 0.8 + 0.5 * r2)), 0.6);
      float scallop = 0.75 + 0.25 * abs(sin(u * puffs * 3.14159));
      float th = (0.13 + 0.15 * hash12(vec2(cell * 2.1, row + 0.5))) * lens * scallop;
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

/**
 * Swells (the open sea only, uSwell = 1): long rollers coming in from the west-north-west, beyond
 * the wave pier, big out on the open water and dying down as they near the boardwalk, so
 * the sea round the walk stays as still as a print and the far sea heaves. Room-local metres:
 * uToLocal takes world xz into the room's plan; the rollers' size is set by the distance from the
 * loop's middle.
 */
/** The sea's clock (seconds), shared by the rollers and the boats riding them. */
export const SEA_CLOCK = { t: 0 };

const fr = (x: number) => x - Math.floor(x);
function hash12(x: number, y: number): number {
  let a = fr(x * 0.1031),
    b = fr(y * 0.1031),
    c = fr(x * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fr((a + b) * c);
}
function vnoise(x: number, y: number): number {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = x - ix,
    fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx),
    uy = fy * fy * (3 - 2 * fy);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(hash12(ix, iy), hash12(ix + 1, iy), ux),
    l(hash12(ix, iy + 1), hash12(ix + 1, iy + 1), ux),
    uy,
  );
}
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const DIR = (() => {
  const l = Math.hypot(0.93, 0.36);
  return [0.93 / l, 0.36 / l];
})();
const DIR2 = [Math.SQRT1_2, -Math.SQRT1_2];

/** The rollers' height (metres above the still sea) at room-local (x, z): seaVertex's swell(), in JS. */
export function swellAt(x: number, z: number, t = SEA_CLOCK.t): number {
  const d = Math.hypot(x + 3, (z + 23) * 0.8);
  let a = Math.pow(smooth(12, 45, d), 1.2) * 7;
  const along = x * -DIR[1] + z * DIR[0];
  const ax = x * DIR[0] + z * DIR[1];
  const ph = (ax / 26) * 6.2832 - t * 0.95 + 0.8 * vnoise(along * 0.04, 0);
  a *= 0.45 + 0.55 * vnoise(along * 0.06 + t * 0.05, ax * 0.02);
  const c = Math.pow(0.5 + 0.5 * Math.cos(ph), 2.2);
  const ph2 = ((x * DIR2[0] + z * DIR2[1]) / 9) * 6.2832 - t * 1.5;
  return a * (c + 0.12 * Math.sin(ph2));
}

export const seaVertex = /* glsl */ `
  uniform float uTime;
  uniform float uSwell;
  uniform mat4 uToLocal;
  uniform vec3 uEye;
  varying vec3 vW;
  varying float vCrest;
  ${noise}

  // Height (metres) of the rollers at room-local p, and how near a crest (0 trough .. 1 crest).
  float swell(vec2 p, out float crest) {
    // Out from the loop's middle: still within ~12 m, rising to full size (7 m) 45 m out.
    float d = length((p - vec2(-3.0, -23.0)) * vec2(1.0, 0.8));
    float a = pow(smoothstep(12.0, 45.0, d), 1.2) * 7.0;
    vec2 dir = normalize(vec2(0.93, 0.36));      // travelling east-south-east, toward the walk
    float along = dot(p, vec2(-dir.y, dir.x));
    float ph = dot(p, dir) / 26.0 * 6.2832 - uTime * 0.95 + 0.8 * vnoise(vec2(along * 0.04, 0.0));
    // Crests break up along their length: a roller rises and falls as it runs.
    a *= 0.45 + 0.55 * vnoise(vec2(along * 0.06 + uTime * 0.05, dot(p, dir) * 0.02));
    // A steep front and a long back, as rollers have before they break.
    float c = 0.5 + 0.5 * cos(ph);
    c = pow(c, 2.2);
    float ph2 = dot(p, normalize(vec2(0.7, -0.7))) / 9.0 * 6.2832 - uTime * 1.5;
    float h = a * (c + 0.12 * sin(ph2));
    crest = c * smoothstep(0.3, 1.2, a);
    return h;
  }

  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vCrest = 0.0;
    if (uSwell > 0.5) {
      vec2 p = (uToLocal * vec4(w.x, 0.0, w.z, 1.0)).xz;
      float crest;
      float h = swell(p, crest);
      // Flat again at the rim, so the horizon line stays clean.
      float rim = 1.0 - smoothstep(58.0, 72.0, length(w.xz - uEye.xz));
      w.y += h * rim;
      vCrest = crest * rim;
    }
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
export const seaFragment = /* glsl */ `
  uniform vec3 uNear;
  uniform vec3 uFar;
  uniform vec3 uLine;
  uniform vec3 uFoam;
  uniform vec3 uInk;
  uniform vec3 uEye;
  uniform float uTime;
  uniform float uRow;      // metres between rows of waves
  uniform float uFarDist;  // where the blue is deepest
  varying vec3 vW;
  varying float vCrest;
  ${noise}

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

  void main() {
    vec2 q = vW.xz;
    float dist = length(q - uEye.xz);
    // Two blocks of blue, wiped deeper toward the horizon: the darker for the troughs, the lighter for each wave's face.
    float far = smoothstep(4.0, uFarDist, dist);
    vec3 deep = mix(uNear * 0.78, uFar, far);
    vec3 face = mix(uNear * 1.1, mix(uFar, uNear, 0.35), far);
    vec2 p = vec2(q.x, q.y / uRow);
    // Waves turn the same way everywhere: rows run east-west.
    float crest, side;
    float dRow = waves(vec2(p.x, p.y), uTime, crest, side);
    float w = fwidth(p.y);
    float fade = 1.0 - smoothstep(0.12, 0.35, w);
    // The face: a band on the near side of each cut line (toward the viewer's south), its far edge hard.
    float band = (1.0 - smoothstep(0.3 - w, 0.3 + w, side)) * step(0.0, side) * fade;
    vec3 col = mix(deep, face, band);
    // The rollers: their backs in the deep blue, their upper faces the lighter, their crests capped
    // white with a ragged lower edge and an ink line under it.
    float rise = smoothstep(0.3, 0.7, vCrest);
    col = mix(col, mix(face, uNear * 1.35, 0.5), rise * 0.85);
    float capEdge = 0.74 + 0.08 * vnoise(q * 0.9);
    float cap = smoothstep(capEdge, capEdge + 0.02, vCrest);
    float capLine = smoothstep(capEdge - 0.035, capEdge - 0.01, vCrest) * (1.0 - cap);
    col = mix(col, uInk, capLine * 0.8);
    col = mix(col, uFoam, cap);
    // The key block: an ink line along each wave.
    float ink = (1.0 - smoothstep(w * 0.7, w * 1.7 + 0.015, dRow)) * fade;
    col = mix(col, uInk, ink * mix(0.9, 0.5, far));
    // Only now and then a crest is cut white.
    col = mix(col, uFoam, crest * ink);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function seaMaterial(opts: {
  near: string;
  far: string;
  line: string;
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
      uLine: { value: new THREE.Color(opts.line) },
      uFoam: { value: new THREE.Color("#f1ecdf") },
      uInk: { value: new THREE.Color("#12254a") },
      uEye: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uRow: { value: opts.row },
      uFarDist: { value: opts.farDist },
      uSwell: { value: opts.swell ? 1 : 0 },
      uToLocal: { value: new THREE.Matrix4() },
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
    float N = 40.0;
    float a = az / 6.28318 * N + (vnoise(vec2(az * 3.0, h * 7.0)) - 0.5) * 0.5;
    float ci = floor(a);
    float fa = fract(a) - 0.5 - (hash11(ci * 1.3) - 0.5) * 0.35;
    float len = mix(0.1, 0.42, pow(hash11(ci * 7.1 + 2.0), 1.3)) * mix(1.3, 1.0, uRed);
    float t = (h - (0.985 - len)) / len;
    float width = (0.12 + 0.7 * t * t + 0.16 * hash11(ci * 5.3)) * (0.6 + 0.8 * vnoise(vec2(ci * 3.0, h * 24.0)));
    float streak = step(0.0, t) * (1.0 - smoothstep(width * 0.42, width * 0.5, abs(fa)));
    float fork = step(0.5, hash11(ci + 0.7)) * step(0.25, t) * (1.0 - smoothstep(0.03, 0.045, abs(fa - 0.32 * (1.0 - t) * (hash11(ci + 4.0) - 0.5) * 2.0)));
    float cap = step(0.972 - 0.02 * vnoise(vec2(az * 26.0, 1.0)), h);
    float snow = max(max(streak, fork), cap);
    col = mix(col, mix(vec3(0.92, 0.9, 0.84), vec3(0.95, 0.95, 0.96), 1.0 - uRed), snow);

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
    const r = 0.055 + 0.945 * Math.pow(1 - y, 1.9);
    pts.push(new THREE.Vector2(r, y * 0.985));
  }
  pts.push(new THREE.Vector2(0.03, 1.0), new THREE.Vector2(0, 0.995));
  return new THREE.LatheGeometry(pts, 128);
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
        line: "#6b9cc9",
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
    if (g?.parent)
      (sea.uniforms.uToLocal.value as THREE.Matrix4)
        .copy(g.parent.matrixWorld)
        .invert();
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
        <ringGeometry args={[0.01, 76, 192, 72]} />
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
