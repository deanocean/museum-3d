import * as THREE from 'three';
import { textTexture } from '../../lib/proceduralTextures';

const SERIF = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';

/**
 * A few constellations everyone knows, drawn with their real stars: positions
 * in right ascension (hours) and declination (degrees), visual magnitude, and
 * the lines that join them. Each is placed where it reads best in the hall
 * (`az` degrees clockwise from north, `alt` degrees above the horizon), keeping
 * its true shape and size, rather than as one night's real sky.
 */
interface Star {
  ra: number;
  dec: number;
  mag: number;
}
interface Constellation {
  name: string;
  stars: Star[];
  lines: [number, number][];
  az: number;
  alt: number;
  /** Turn on the sky, degrees. */
  roll: number;
}

const s = (ra: number, dec: number, mag: number): Star => ({ ra, dec, mag });

export const CONSTELLATIONS: Constellation[] = [
  {
    // Above The Starry Night.
    name: '北斗七星',
    stars: [s(11.06, 61.75, 1.8), s(11.03, 56.38, 2.4), s(11.9, 53.69, 2.4), s(12.26, 57.03, 3.3), s(12.9, 55.96, 1.8), s(13.4, 54.93, 2.2), s(13.79, 49.31, 1.9)],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]],
    az: 8,
    alt: 21,
    roll: 0,
  },
  {
    name: '仙后座',
    stars: [s(0.15, 59.15, 2.3), s(0.68, 56.54, 2.2), s(0.95, 60.72, 2.2), s(1.43, 60.24, 2.7), s(1.91, 63.67, 3.4)],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4]],
    az: 312,
    alt: 44,
    roll: 20,
  },
  {
    name: '天鵝座',
    stars: [s(20.69, 45.28, 1.3), s(20.37, 40.26, 2.2), s(19.51, 27.96, 3.1), s(20.77, 33.97, 2.5), s(19.75, 45.13, 2.9)],
    lines: [[0, 1], [1, 2], [4, 1], [1, 3]],
    az: 40,
    alt: 72,
    roll: 0,
  },
  {
    name: '獵戶座',
    stars: [
      s(5.92, 7.41, 0.5),
      s(5.42, 6.35, 1.6),
      s(5.68, -1.94, 1.8),
      s(5.6, -1.2, 1.7),
      s(5.53, -0.3, 2.2),
      s(5.8, -9.67, 2.1),
      s(5.24, -8.2, 0.1),
      s(5.59, 9.93, 3.4),
    ],
    lines: [[7, 0], [7, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]],
    az: 175,
    alt: 32,
    roll: 0,
  },
  {
    name: '天蠍座',
    stars: [
      s(16.09, -19.81, 2.6),
      s(16.01, -22.62, 2.3),
      s(15.98, -26.11, 2.9),
      s(16.49, -26.43, 1.0),
      s(16.6, -28.22, 2.8),
      s(16.84, -34.29, 2.3),
      s(16.86, -38.05, 3.0),
      s(16.9, -42.36, 3.6),
      s(17.2, -43.24, 3.3),
      s(17.62, -43.0, 1.9),
      s(17.79, -40.13, 3.0),
      s(17.71, -39.03, 2.4),
      s(17.56, -37.1, 1.6),
    ],
    lines: [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12]],
    az: 245,
    alt: 26,
    roll: -15,
  },
  {
    name: '獅子座',
    stars: [
      s(10.14, 11.97, 1.4),
      s(10.12, 16.76, 3.5),
      s(10.33, 19.84, 2.0),
      s(10.28, 23.42, 3.4),
      s(9.88, 26.01, 3.9),
      s(9.76, 23.77, 3.0),
      s(11.24, 20.52, 2.6),
      s(11.24, 15.43, 3.3),
      s(11.82, 14.57, 2.1),
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [6, 8], [8, 7], [7, 0]],
    az: 105,
    alt: 34,
    roll: 0,
  },
];

const RAD = Math.PI / 180;

function equatorial(st: Star): THREE.Vector3 {
  const ra = st.ra * 15 * RAD;
  const dec = st.dec * RAD;
  return new THREE.Vector3(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec));
}

/** Unit direction in the hall (y up, north −z) for each star of a constellation. */
export function placeConstellation(c: Constellation): THREE.Vector3[] {
  // Tangent-plane coordinates about the constellation's centre: east and north, in radians.
  const pts = c.stars.map(equatorial);
  const centre = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).normalize();
  const pole = new THREE.Vector3(0, 0, 1);
  const east = new THREE.Vector3().crossVectors(pole, centre).normalize();
  const north = new THREE.Vector3().crossVectors(centre, east);
  const roll = c.roll * RAD;
  // Where it goes in the hall, with "up" on the sky toward the zenith.
  const az = c.az * RAD;
  const alt = c.alt * RAD;
  const target = new THREE.Vector3(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
  const up0 = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(target, up0).normalize();
  const up = new THREE.Vector3().crossVectors(right, target);
  return pts.map((p) => {
    const x = p.dot(east) / p.dot(centre);
    const y = p.dot(north) / p.dot(centre);
    // As the sky is seen from below: celestial north up, east to the left.
    const u0 = -x;
    const u = u0 * Math.cos(roll) - y * Math.sin(roll);
    const v = u0 * Math.sin(roll) + y * Math.cos(roll);
    return target.clone().addScaledVector(right, u).addScaledVector(up, v).normalize();
  });
}

const starVertex = /* glsl */ `
  attribute float size;
  attribute float phase;
  uniform float uScale;
  uniform float uTime;
  varying float vBright;
  varying float vSize;
  void main() {
    vSize = size;
    // A slow, deep twinkle, each star on its own rhythm.
    vBright = 0.78 + 0.22 * sin(uTime * (0.6 + fract(phase * 7.1)) + phase * 40.0);
    gl_PointSize = size * uScale;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
/** Soft core and glow; the brightest stars also get faint four-point diffraction spikes. */
const starFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vBright;
  varying float vSize;
  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float d = length(p);
    float core = exp(-d * d * 60.0) * 2.2;
    float glow = exp(-d * d * 7.0) * 0.35;
    float spikes = (exp(-abs(p.x) * 70.0) * exp(-abs(p.y) * 3.2) + exp(-abs(p.y) * 70.0) * exp(-abs(p.x) * 3.2)) * smoothstep(14.0, 22.0, vSize) * 0.9;
    gl_FragColor = vec4(uColor * (core + glow + spikes) * vBright, 1.0);
  }
`;

const lineVertex = /* glsl */ `
  attribute float along;
  attribute float across;
  attribute float group;
  varying float vAlong;
  varying float vAcross;
  varying float vGroup;
  void main() {
    vAlong = along;
    vAcross = across;
    vGroup = group;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
/** A fine line of light with soft edges; each figure breathes slowly, and now and then a glint runs along it. */
const lineFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  varying float vAlong;
  varying float vAcross;
  varying float vGroup;
  void main() {
    float edge = exp(-vAcross * vAcross * 9.0);
    float breathe = 0.55 + 0.45 * sin(uTime * 0.35 + vGroup * 1.9);
    float t = fract(uTime * 0.05 + vGroup * 0.173);
    float glint = exp(-pow((vAlong - t * 1.6 + 0.3) * 9.0, 2.0)) * 1.6;
    // Ends fade, so a line seems to leave one star and arrive at the next.
    float ends = smoothstep(0.0, 0.18, vAlong) * smoothstep(1.0, 0.82, vAlong);
    gl_FragColor = vec4(uColor * edge * ends * (breathe + glint), 1.0);
  }
`;

/**
 * The constellations, as one group of objects to place in the sky: soft
 * twinkling stars (larger and spiked for the brightest), fine lines of light
 * between them that breathe slowly, and each figure's name in small serif
 * characters beneath it.
 */
export function constellationObjects(radius: number, pixelRatio: number) {
  const pos: number[] = [];
  const size: number[] = [];
  const phase: number[] = [];
  const lpos: number[] = [];
  const along: number[] = [];
  const across: number[] = [];
  const group: number[] = [];
  const index: number[] = [];
  const labels: { text: string; position: THREE.Vector3 }[] = [];
  const LINE_WIDTH = 0.09;

  CONSTELLATIONS.forEach((c, ci) => {
    const dirs = placeConstellation(c);
    dirs.forEach((d, i) => {
      pos.push(d.x * radius, d.y * radius, d.z * radius);
      size.push(Math.max(6, 26 - c.stars[i].mag * 7));
      phase.push(ci * 3.7 + i * 1.31);
    });
    for (const [a, b] of c.lines) {
      const pa = dirs[a].clone().multiplyScalar(radius);
      const pb = dirs[b].clone().multiplyScalar(radius);
      const len = pa.distanceTo(pb);
      // Leave a gap at each star, as on a star chart.
      const dir = pb.clone().sub(pa).normalize();
      const p0 = pa.clone().addScaledVector(dir, Math.min(0.35, len * 0.15));
      const p1 = pb.clone().addScaledVector(dir, -Math.min(0.35, len * 0.15));
      const radial = p0.clone().add(p1).normalize();
      const side = new THREE.Vector3().crossVectors(dir, radial).normalize().multiplyScalar(LINE_WIDTH);
      const base = lpos.length / 3;
      for (const [p, t] of [[p0, 0], [p1, 1]] as const) {
        for (const k of [-1, 1]) {
          const q = p.clone().addScaledVector(side, k);
          lpos.push(q.x, q.y, q.z);
          along.push(t);
          across.push(k);
          group.push(ci);
        }
      }
      index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
    // Name under the figure's lowest star.
    const centre = dirs.reduce((acc, d) => acc.add(d), new THREE.Vector3()).normalize();
    const lowest = Math.min(...dirs.map((d) => d.y));
    const at = centre.clone();
    at.y = lowest - 0.045;
    labels.push({ text: c.name, position: at.normalize().multiplyScalar(radius) });
  });

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  starGeo.setAttribute('size', new THREE.Float32BufferAttribute(size, 1));
  starGeo.setAttribute('phase', new THREE.Float32BufferAttribute(phase, 1));
  const time = { value: 0 };
  const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false } as const;
  const starMat = new THREE.ShaderMaterial({
    vertexShader: starVertex,
    fragmentShader: starFragment,
    uniforms: { uColor: { value: new THREE.Color('#eef2ff') }, uScale: { value: pixelRatio }, uTime: time },
    ...additive,
  });
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lpos, 3));
  lineGeo.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  lineGeo.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
  lineGeo.setAttribute('group', new THREE.Float32BufferAttribute(group, 1));
  lineGeo.setIndex(index);
  const lineMat = new THREE.ShaderMaterial({
    vertexShader: lineVertex,
    fragmentShader: lineFragment,
    uniforms: { uColor: { value: new THREE.Color('#9fb6ff').multiplyScalar(0.5) }, uTime: time },
    side: THREE.DoubleSide,
    ...additive,
  });

  const stars = new THREE.Points(starGeo, starMat);
  const lines = new THREE.Mesh(lineGeo, lineMat);
  const names = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const nameMats: THREE.Material[] = [];
  const nameGeo = new THREE.PlaneGeometry(6.4, 1.6);
  for (const l of labels) {
    const tex = textTexture(512, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = `300 64px ${SERIF}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(200,214,255,1)';
      // Letter-spaced, as on an old celestial atlas.
      const chars = Array.from(l.text);
      const step = 84;
      chars.forEach((ch, i) => ctx.fillText(ch, w / 2 + (i - (chars.length - 1) / 2) * step, h / 2));
    });
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1, 1, 1).multiplyScalar(0.6), toneMapped: false, ...additive });
    const mesh = new THREE.Mesh(nameGeo, mat);
    mesh.position.copy(l.position);
    mesh.lookAt(0, l.position.y * 0.0, 0);
    names.add(mesh);
    textures.push(tex);
    nameMats.push(mat);
  }
  stars.frustumCulled = lines.frustumCulled = false;
  return {
    stars,
    lines,
    names,
    time,
    dispose: () => {
      starGeo.dispose();
      starMat.dispose();
      lineGeo.dispose();
      lineMat.dispose();
      nameGeo.dispose();
      textures.forEach((t) => t.dispose());
      nameMats.forEach((m) => m.dispose());
    },
  };
}
