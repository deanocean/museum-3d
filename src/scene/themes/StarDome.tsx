import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../../state/store';

const vertexShader = /* glsl */ `
  attribute vec3 skyDir;
  varying vec3 vDir;
  void main() {
    vDir = normalize(skyDir);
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
  varying vec3 vDir;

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
    float size = mix(0.05, 0.14, pow(hash13(cell + seed + 2.9), 6.0));
    float core = smoothstep(size, 0.0, d);
    float halo = smoothstep(size * 4.0, 0.0, d) * 0.18;
    float twinkle = 0.75 + 0.25 * sin(uTime * (1.0 + h * 5.0) + h * 40.0);
    float temp = hash13(cell + seed + 7.7);
    vec3 tint = mix(vec3(0.75, 0.85, 1.25), vec3(1.25, 1.0, 0.7), temp);
    return tint * (core * 2.6 + halo) * twinkle;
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

    vec3 zenith = vec3(0.006, 0.010, 0.030);
    vec3 horizon = vec3(0.030, 0.050, 0.120);
    vec3 col = mix(horizon, zenith, pow(alt, 0.6));

    // Milky band across the dome.
    float band = exp(-pow(dot(sdir, normalize(vec3(0.35, 0.25, 1.0))) * 3.2, 2.0));
    float dust = fbm(sdir * 6.0);
    col += vec3(0.05, 0.07, 0.13) * band * (0.5 + dust);

    // Van Gogh strokes: bright banded eddies that only appear with uSwirl.
    if (uSwirl > 0.001) {
      float eddy = fbm(sdir * 3.5 + vec3(0.0, uTime * 0.03, 0.0));
      float strokes = 0.5 + 0.5 * sin(eddy * 38.0 + dot(sdir, vec3(4.0, 1.0, 3.0)));
      vec3 swirlCol = mix(vec3(0.10, 0.20, 0.55), vec3(0.85, 0.80, 0.45), smoothstep(0.62, 0.95, strokes * eddy * 1.6));
      col = mix(col, swirlCol * (0.25 + strokes * 0.35), uSwirl * 0.75);
    }

    col += stars(sdir, 60.0, 0.35, 0.0);
    col += stars(sdir, 140.0, 0.22, 17.0) * 0.7;
    col += stars(sdir, 320.0, 0.16, 41.0) * 0.45;

    // Fade toward the rim where the dome meets the walls.
    col *= mix(1.0, smoothstep(0.0, 0.12, alt) * 0.85 + 0.15, uRimFade);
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

export function StarDome({ radius, baseY, vault, swirlPaintingId, rimFade = true, spin = 0, below = false }: StarDomeProps) {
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
        uniforms: { uTime: { value: 0 }, uSwirl: { value: 0 }, uRimFade: { value: 1 }, uSpin: { value: 0 } },
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    [],
  );

  material.uniforms.uRimFade.value = rimFade ? 1 : 0;
  material.uniforms.uSpin.value = spin;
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
