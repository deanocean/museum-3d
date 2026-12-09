import * as THREE from 'three';
import type { FrameStyle } from '../content/types';

/**
 * Picture-frame mouldings as cross-section profiles swept around the picture,
 * the way a framer cuts a length of moulding and mitres its corners.
 *
 * A profile runs from the outer edge at the wall to the sight edge beside the
 * canvas, in units of the moulding: d = 0 at the outer edge to 1 at the sight
 * edge, z = 0 at the wall to 1 at the moulding's full depth.
 */
export type P = [number, number];

function arc(cd: number, cz: number, r: number, fromDeg: number, toDeg: number, steps = 7): P[] {
  const pts: P[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    pts.push([cd + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return pts;
}

/** Arcs are drawn in d units; z is scaled so a round bead stays round on the actual moulding. */
export const PROFILES: Record<FrameStyle, (aspect: number) => P[]> = {
  // Carved-and-gilded Louis-style moulding: torus at the outer edge, a hollow,
  // a rising sweep to a bead, then a slope down to a small sight bead.
  gilded: (k) => [
    [0, 0],
    [0, 0.5],
    ...arc(0.12, 0.5, 0.12, 180, 0).map(([d, z]): P => [d, 0.5 + (z - 0.5) * k]),
    ...arc(0.33, 0.5, 0.09, 180, 360).map(([d, z]): P => [d, 0.5 + (z - 0.5) * k]),
    [0.5, 0.92],
    ...arc(0.57, 0.92, 0.07, 180, 0, 6).map(([d, z]): P => [d, 0.92 + (z - 0.92) * k]),
    [0.88, 0.55],
    ...arc(0.94, 0.55, 0.06, 180, 0, 5).map(([d, z]): P => [d, 0.55 + (z - 0.55) * k]),
    [1, 0.2],
  ],
  // Worn gilding: the same carved moulding, a little flatter.
  antiqueGilt: (k) => PROFILES.gilded(k * 0.8),
  // Dark-stained wood: rounded outer edge, a broad flat, and a cove into the sight edge.
  darkWood: (k) => [
    [0, 0],
    [0, 0.72],
    ...arc(0.16, 0.72, 0.16, 180, 90, 6).map(([d, z]): P => [d, 0.72 + (z - 0.72) * k]),
    [0.62, 0.88],
    ...arc(0.62, 0.68, 0.2, 90, 0, 6).map(([d, z]): P => [d, 0.68 + (z - 0.68) * k]),
    [0.84, 0.62],
    [1, 0.62],
    [1, 0.25],
  ],
  // Modern black lacquer: a crisp block with a fine chamfer to the sight edge.
  blackLacquer: () => [
    [0, 0],
    [0, 1],
    [0.8, 1],
    [1, 0.82],
    [1, 0.3],
  ],
};

/**
 * Sweeps a profile around a w × h opening. `band` is the moulding width seen
 * from the front, `depth` how far it stands off the wall, `gap` the space left
 * between sight edge and canvas. Normals are smooth along curves and hard at
 * corners of the profile; UVs run in metres along the moulding and across it.
 */
export function sweepFrame(style: FrameStyle, w: number, h: number, band: number, depth: number, gap = 0.002): THREE.BufferGeometry {
  const reach = band - gap;
  return sweepProfile(PROFILES[style](reach / depth), w, h, band, depth, gap);
}

/**
 * Sweeps any profile (in the units above: d from the outer edge to the sight
 * edge, z off the wall) around a w × h opening; see sweepFrame. Door surrounds
 * use it too, with the sill run below the floor where it is not wanted.
 */
export function sweepProfile(unitProfile: readonly P[], w: number, h: number, band: number, depth: number, gap = 0): THREE.BufferGeometry {
  const reach = band - gap;
  const profile = unitProfile.map(([d, z]): P => [d * reach, z * depth]);
  // Per-segment 2D normals (rotate the tangent -90°), then per-vertex: shared across a joint only when smooth.
  const segN = profile.slice(0, -1).map((p, i) => {
    const q = profile[i + 1];
    const dd = q[0] - p[0];
    const dz = q[1] - p[1];
    const l = Math.hypot(dd, dz) || 1;
    return [-dz / l, dd / l] as P;
  });
  const SMOOTH = Math.cos((40 * Math.PI) / 180);

  const ox = w / 2 + band;
  const oy = h / 2 + band;
  // Sides as (outward direction, along direction, half length at the outer edge).
  const sides: { o: P; a: P; half: number; reachHalf: number }[] = [
    { o: [0, -1], a: [1, 0], half: ox, reachHalf: oy },
    { o: [1, 0], a: [0, 1], half: oy, reachHalf: ox },
    { o: [0, 1], a: [-1, 0], half: ox, reachHalf: oy },
    { o: [-1, 0], a: [0, -1], half: oy, reachHalf: ox },
  ];
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  let arcLen = 0;
  const vAt: number[] = [0];
  for (let i = 1; i < profile.length; i++) {
    arcLen += Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]);
    vAt.push(arcLen);
  }
  for (const s of sides) {
    // Corner points of this side at inset d: centre-relative, mitred (half length shrinks by d).
    const corner = (d: number, sign: number): P => {
      const half = s.half - d;
      const out = s.reachHalf - d;
      return [s.o[0] * out + s.a[0] * half * sign, s.o[1] * out + s.a[1] * half * sign];
    };
    for (let i = 0; i < segN.length; i++) {
      const [d0, z0] = profile[i];
      const [d1, z1] = profile[i + 1];
      const n = segN[i];
      const prev = segN[i - 1];
      const next = segN[i + 1];
      const nAt = (other: P | undefined): P => {
        if (!other || n[0] * other[0] + n[1] * other[1] < SMOOTH) return n;
        const m: P = [n[0] + other[0], n[1] + other[1]];
        const l = Math.hypot(m[0], m[1]);
        return [m[0] / l, m[1] / l];
      };
      const n0 = nAt(prev);
      const n1 = nAt(next);
      const to3 = (nn: P) => [-s.o[0] * nn[0], -s.o[1] * nn[0], nn[1]];
      const A0 = corner(d0, -1), B0 = corner(d0, 1), A1 = corner(d1, -1), B1 = corner(d1, 1);
      const quad: [P, number, number[], number, number][] = [
        [A0, z0, to3(n0), -1, vAt[i]],
        [B0, z0, to3(n0), 1, vAt[i]],
        [B1, z1, to3(n1), 1, vAt[i + 1]],
        [A1, z1, to3(n1), -1, vAt[i + 1]],
      ];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [p, z, nn, side, v] = quad[k];
        pos.push(p[0], p[1], z);
        nor.push(nn[0], nn[1], nn[2]);
        uv.push(p[0] * s.a[0] + p[1] * s.a[1] + side * 0, v);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}
