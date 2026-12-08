import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../../state/store';

const vertexShader = /* glsl */ `
  attribute vec3 skyDir;
  varying vec3 vDir;
  varying float vBelow;
  void main() {
    vDir = normalize(skyDir);
    vBelow = step(position.y, -0.001);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Night sky on the inside of a hemisphere: three layers of stars that twinkle,
 * a faint milky band, and a horizon glow. uSwirl (0..1) folds the sky into the
 * rolling eddies of The Starry Night.
 */
const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uSwirl;
  uniform float uRimFade;
  uniform float uSpin;
  uniform vec3 uMoon;
  uniform float uMoonOn;
  uniform float uMeteors;
  varying vec3 vDir;
  varying float vBelow;

  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }

  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash13(i);
    float n100 = hash13(i + vec3(1, 0, 0));
    float n010 = hash13(i + vec3(0, 1, 0));
    float n110 = hash13(i + vec3(1, 1, 0));
    float n001 = hash13(i + vec3(0, 0, 1));
    float n101 = hash13(i + vec3(1, 0, 1));
    float n011 = hash13(i + vec3(0, 1, 1));
    float n111 = hash13(i + vec3(1, 1, 1));
    return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
               mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  // One layer of point stars: a jittered star per grid cell, most cells empty.
  vec3 stars(vec3 dir, float scale, float density, float seed) {
    vec3 p = dir * scale;
    vec3 cell = floor(p);
    vec3 local = fract(p) - 0.5;
    float h = hash13(cell + seed);
    if (h > density) return vec3(0.0);
    vec3 jitter = vec3(hash13(cell + seed + 1.7), hash13(cell + seed + 4.1), hash13(cell + seed + 9.3)) - 0.5;
    float d = length(local - jitter * 0.7);
    float size = mix(0.035, 0.11, pow(hash13(cell + seed + 2.9), 8.0));
    // Never smaller than about a pixel: a sub-pixel star sparkles on and off as
    // the view moves. Grow it to a pixel and dim it to keep its brightness.
    float px = length(fwidth(p)) * 0.6;
    float r = max(size, px);
    float core = smoothstep(r, r * 0.2, d) * (size * size) / (r * r);
    // Only the brightest few get a faint glow.
    float halo = smoothstep(size * 3.0, 0.0, d) * 0.12 * step(0.09, size);
    float twinkle = 0.75 + 0.25 * sin(uTime * (1.0 + h * 5.0) + h * 40.0);
    float temp = hash13(cell + seed + 7.7);
    vec3 tint = mix(vec3(0.75, 0.85, 1.25), vec3(1.25, 1.0, 0.7), temp);
    // The brightest few in each layer shine twice as hard, so the eye has somewhere to go.
    float bright = 1.0 + step(0.95, hash13(cell + seed + 5.3));
    return tint * (core * 2.6 + halo) * twinkle * bright;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float alt = clamp(dir.y, 0.0, 1.0);
    // The whole sky turns, very slowly, about the vertical.
    float sa = uTime * uSpin;
    dir = vec3(cos(sa) * dir.x - sin(sa) * dir.z, dir.y, sin(sa) * dir.x + cos(sa) * dir.z);

    // Swirl: twist the sky around a few centres, like brush strokes.
    vec3 sdir = dir;
    if (uSwirl > 0.001) {
      float t = uTime * 0.05;
      float flow = fbm(dir * 2.2 + vec3(t, 0.0, -t));
      float ang = (flow - 0.5) * 6.2832 * 0.9 * uSwirl;
      float c = cos(ang), s = sin(ang);
      sdir = normalize(vec3(c * dir.x - s * dir.z, dir.y, s * dir.x + c * dir.z));
    }

    vec3 zenith = vec3(0.0012, 0.002, 0.006);
    vec3 horizon = vec3(0.016, 0.028, 0.072);
    vec3 col = mix(horizon, zenith, pow(alt, 0.35));

    // Milky band across the dome.
    float band = exp(-pow(dot(sdir, normalize(vec3(0.35, 0.25, 1.0))) * 3.2, 2.0));
    float dust = fbm(sdir * 6.0);
    col += vec3(0.05, 0.065, 0.11) * band * (0.4 + dust);
    // Colour in the band: faint violet and teal clouds of gas.
    float gas = fbm(sdir * 2.6 + 7.0);
    float gas2 = fbm(sdir * 4.1 - 3.0);
    col += band * (vec3(0.055, 0.025, 0.075) * smoothstep(0.45, 0.75, gas) + vec3(0.0, 0.035, 0.045) * smoothstep(0.5, 0.8, gas2));
    // A low, warm glow along the horizon, as from towns far away.
    col += vec3(0.025, 0.02, 0.03) * exp(-alt * 22.0);
    // Dark dust lanes along the band.
    col *= 1.0 - 0.3 * band * band * smoothstep(0.58, 0.74, fbm(sdir * 16.0 + 3.1));

    // Van Gogh strokes: bright banded eddies that only appear with uSwirl.
    if (uSwirl > 0.001) {
      float eddy = fbm(sdir * 3.5 + vec3(0.0, uTime * 0.03, 0.0));
      float strokes = 0.5 + 0.5 * sin(eddy * 38.0 + dot(sdir, vec3(4.0, 1.0, 3.0)));
      vec3 swirlCol = mix(vec3(0.05, 0.10, 0.30), vec3(0.30, 0.42, 0.75), smoothstep(0.62, 0.95, strokes * eddy * 1.6));
      col = mix(col, swirlCol * (0.15 + strokes * 0.15), uSwirl * 0.3);
    }

    col += stars(sdir, 60.0, 0.35, 0.0);

    // The moon: a thin crescent with a soft halo; earthshine on the dark side.
    if (uMoonOn > 0.5) {
      float a = acos(clamp(dot(dir, uMoon), -1.0, 1.0));
      float R = 0.021;
      vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon));
      vec3 shadowCentre = normalize(uMoon + east * R * 0.55 + vec3(0.0, R * 0.25, 0.0));
      float lit = smoothstep(R, R * 0.92, a) * smoothstep(R * 0.86, R * 0.98, acos(clamp(dot(dir, shadowCentre), -1.0, 1.0)));
      float disc = smoothstep(R, R * 0.92, a);
      col = mix(col, vec3(0.012, 0.014, 0.02), disc * 0.85);
      col += vec3(1.0, 0.93, 0.78) * lit * 2.4 + vec3(0.03, 0.035, 0.05) * disc;
      col += vec3(0.22, 0.2, 0.17) * exp(-a * 34.0) * 0.6 + vec3(0.05, 0.05, 0.06) * exp(-a * 7.0);
    }

    // Now and then a meteor: a short bright streak with a fading tail.
    if (uMeteors > 0.5) {
      float P = 7.0;
      float k = floor(uTime / P);
      float tt = uTime - k * P;
      if (tt < 1.1) {
        vec3 h = vec3(hash13(vec3(k, 1.0, 2.0)), hash13(vec3(k, 3.0, 4.0)), hash13(vec3(k, 5.0, 6.0)));
        float az = h.x * 6.2832;
        float el = mix(0.45, 1.1, h.y);
        vec3 s0 = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
        vec3 m = normalize(cross(s0, normalize(vec3(h.z - 0.5, -1.0, 0.3))));
        vec3 n = cross(s0, m);
        float along = atan(dot(dir, m), dot(dir, s0));
        float perp = dot(dir, n);
        float head = tt * 0.32;
        float tail = 0.11;
        float on = step(0.0, dot(dir, s0)) * smoothstep(head - tail, head, along) * step(along, head);
        float fade = smoothstep(0.0, 0.15, tt) * smoothstep(1.1, 0.7, tt);
        col += vec3(0.9, 0.95, 1.0) * on * exp(-perp * perp * 2.0e6) * fade * 1.8;
      }
    }
    col += stars(sdir, 140.0, 0.22, 17.0) * 0.7;
    col += stars(sdir, 320.0, 0.16, 41.0) * 0.45;
    // A dense dust of faint stars, thickest in the band.
    col += stars(sdir, 700.0, 0.10 + 0.25 * band, 73.0) * 0.3;

    // Fade toward the rim where the dome meets the walls.
    col *= mix(1.0, smoothstep(0.0, 0.12, alt) * 0.85 + 0.15, uRimFade);
    // The mirrored lower half stands for distant water: a little darker than the sky.
    col *= 1.0 - 0.45 * vBelow;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

interface StarDomeProps {
  radius: number;
  /** Height of the dome's base ring. */
  baseY: number;
  /**
   * A shallow barrel vault over a rectangular room instead of a dome: spans
   * `span` metres (across z) and runs `length` metres (along x), rising `rise`.
   */
  vault?: { length: number; span: number; rise: number };
  /** Painting whose close-up view makes the sky swirl. */
  swirlPaintingId?: string;
  /** Darken the sky toward the base ring, where it meets walls. Off for an open horizon. */
  rimFade?: boolean;
  /** Radians per second the sky turns. */
  spin?: number;
  /** Continue the sky, mirrored, below the base ring (see domeGeometry). */
  below?: boolean;
  /** Draw a crescent moon in this direction (in the dome's own frame); the object may be changed later. */
  moon?: THREE.Vector3;
  /** Occasional meteors. */
  meteors?: boolean;
}

/** For the light bake: the painted sky glows faintly, a soft blue fill for the whole room. */
const DOME_GLOW = { bakeEmit: { color: '#22345f', strength: 1.4 } };

/**
 * Hemisphere, with the sky looked up by direction from its centre. With
 * `below`, a full sphere whose lower half shows the sky mirrored, for a room
 * where water reaches the horizon: past the water's edge the sky continues.
 */
function domeGeometry(radius: number, below = false): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(radius, 96, below ? 96 : 48, 0, Math.PI * 2, 0, below ? Math.PI : Math.PI / 2);
  const dir = g.getAttribute('position').clone();
  for (let i = 0; i < dir.count; i++) dir.setY(i, Math.abs(dir.getY(i)));
  g.setAttribute('skyDir', dir);
  return g;
}

/**
 * Barrel vault: an elliptical arch swept along x. Each point looks up the sky
 * as if it were on a dome, so stars keep their size across the curve.
 */
function vaultGeometry({ length, span, rise }: { length: number; span: number; rise: number }): THREE.BufferGeometry {
  const segX = 48;
  const segA = 48;
  const pos: number[] = [];
  const sky: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= segX; i++) {
    const x = -length / 2 + (length * i) / segX;
    for (let j = 0; j <= segA; j++) {
      const t = (Math.PI * j) / segA;
      const z = -Math.cos(t) * (span / 2);
      const y = Math.sin(t) * rise;
      pos.push(x, y, z);
      sky.push((x / (length / 2)) * 0.7, Math.sin(t) + 0.35, -Math.cos(t) * 0.9);
    }
  }
  for (let i = 0; i < segX; i++) {
    for (let j = 0; j < segA; j++) {
      const a = i * (segA + 1) + j;
      const b = a + segA + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('skyDir', new THREE.Float32BufferAttribute(sky, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function StarDome({ radius, baseY, vault, swirlPaintingId, rimFade = true, spin = 0, below = false, moon, meteors = false }: StarDomeProps) {
  const geometry = useMemo(
    () => (vault ? vaultGeometry(vault) : domeGeometry(radius, below)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [radius, below, vault?.length, vault?.span, vault?.rise],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uSwirl: { value: 0 },
          uRimFade: { value: 1 },
          uSpin: { value: 0 },
          uMoon: { value: new THREE.Vector3(0, 1, 0) },
          uMoonOn: { value: 0 },
          uMeteors: { value: 0 },
        },
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    [],
  );

  material.uniforms.uRimFade.value = rimFade ? 1 : 0;
  material.uniforms.uSpin.value = spin;
  if (moon) material.uniforms.uMoon.value = moon;
  material.uniforms.uMoonOn.value = moon ? 1 : 0;
  material.uniforms.uMeteors.value = meteors ? 1 : 0;
  useFrame((_, delta) => {
    material.uniforms.uTime.value += delta;
    const { focusedPaintingId, nearbyPaintingId } = useMuseum.getState();
    const active = swirlPaintingId && (focusedPaintingId === swirlPaintingId || nearbyPaintingId === swirlPaintingId);
    const target = active ? 1 : 0;
    const u = material.uniforms.uSwirl;
    u.value += (target - u.value) * Math.min(1, delta * (active ? 0.35 : 0.8));
  });

  return (
    <mesh position-y={baseY} geometry={geometry} material={material} renderOrder={-1} userData={DOME_GLOW} />
  );
}
