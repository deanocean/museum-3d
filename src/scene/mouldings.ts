import * as THREE from 'three';

/**
 * Architectural mouldings as cross-sections run along a wall. A profile goes
 * from the wall at the bottom (d = 0, y = 0), out over the moulding's face, and
 * back to the wall at the top (d = 0, y = 1); d is the projection from the
 * wall as a fraction of the moulding's depth, y the height as a fraction of
 * its height.
 */
type P = [number, number];

function arc(cd: number, cy: number, rd: number, ry: number, fromDeg: number, toDeg: number, steps = 8): P[] {
  const pts: P[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    pts.push([cd + Math.cos(a) * rd, cy + Math.sin(a) * ry]);
  }
  return pts;
}

export type MouldingName = 'cornice' | 'cove' | 'chairRail' | 'plinth' | 'architrave' | 'band';

export const MOULDINGS: Record<MouldingName, P[]> = {
  // Classical cornice: a bed fillet, an ovolo, a deep corona with a drip, and a cyma recta crown.
  cornice: [
    [0, 0],
    [0.12, 0],
    [0.12, 0.08],
    ...arc(0.12, 0.08, 0.16, 0.14, 270, 360, 6).map(([d, y]): P => [d, y + 0.14]).slice(1),
    [0.3, 0.3],
    [0.62, 0.3],
    [0.62, 0.52],
    [0.58, 0.52],
    [0.58, 0.58],
    ...arc(0.58, 0.82, 0.21, 0.24, 270, 360, 6).slice(1),
    ...arc(1.0, 0.82, 0.21, 0.18, 180, 90, 6).slice(1),
    [1, 1],
    [0, 1],
  ],
  // A concave cove that sweeps out from the wall to the ceiling line.
  cove: [[0, 0], [0.05, 0], ...arc(1.0, 0.0, 0.95, 0.95, 180, 90, 10).map(([d, y]): P => [d, y + 0.05]).slice(0), [1, 1], [0, 1]].map(
    ([d, y]): P => [Math.min(1, d), Math.min(1, y)],
  ),
  // A rounded rail with fillets above and below.
  chairRail: [
    [0, 0],
    [0.45, 0],
    [0.45, 0.18],
    ...arc(0.45, 0.5, 0.55, 0.32, 270, 450, 10).slice(1),
    [0.45, 0.82],
    [0.45, 1],
    [0, 1],
  ],
  // Skirting: a tall plinth with an ogee and a small bead at its top.
  plinth: [
    [0, 0],
    [1, 0],
    [1, 0.72],
    ...arc(1, 0.8, 0.35, 0.08, 270, 180, 5).slice(1),
    ...arc(0.4, 0.8, 0.25, 0.1, 0, 90, 5).slice(1),
    ...arc(0.3, 0.95, 0.12, 0.05, 270, 450, 6).slice(1),
    [0.2, 1],
    [0, 1],
  ],
  // Door and window surround: two stepped fascias and a back band with a bead.
  architrave: [
    [0, 0],
    [0.55, 0],
    [0.55, 0.45],
    [0.75, 0.5],
    [0.75, 0.78],
    ...arc(0.75, 0.86, 0.25, 0.08, 270, 450, 6).slice(1),
    [0.6, 0.94],
    [0.6, 1],
    [0, 1],
  ],
  // A plain projecting band with eased edges.
  band: [[0, 0], [0.85, 0], ...arc(0.85, 0.15, 0.15, 0.15, 270, 360, 4).slice(1), ...arc(0.85, 0.85, 0.15, 0.15, 0, 90, 4).slice(1), [0, 1]],
};

const cache = new Map<string, THREE.BufferGeometry>();

/**
 * The moulding run along x from -length/2 to +length/2, standing on y = 0,
 * its back on the wall plane z = 0 and projecting toward +z, with flat end
 * caps. Geometries are shared by size; do not dispose them.
 */
export function mouldingGeometry(name: MouldingName, length: number, height: number, depth: number): THREE.BufferGeometry {
  const key = `${name}|${length.toFixed(4)}|${height.toFixed(4)}|${depth.toFixed(4)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const prof = MOULDINGS[name].map(([d, y]): P => [d * depth, y * height]);
  const SMOOTH = Math.cos((40 * Math.PI) / 180);
  const segN = prof.slice(0, -1).map((p, i) => {
    const q = prof[i + 1];
    const dd = q[0] - p[0];
    const dy = q[1] - p[1];
    const l = Math.hypot(dd, dy) || 1;
    return [dy / l, -dd / l] as P;
  });
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const x0 = -length / 2;
  const x1 = length / 2;
  let v = 0;
  for (let i = 0; i < segN.length; i++) {
    const [d0, y0] = prof[i];
    const [d1, y1] = prof[i + 1];
    const segLen = Math.hypot(d1 - d0, y1 - y0);
    if (segLen < 1e-6) continue;
    const n = segN[i];
    const blend = (o: P | undefined): P => {
      if (!o || n[0] * o[0] + n[1] * o[1] < SMOOTH) return n;
      const m: P = [n[0] + o[0], n[1] + o[1]];
      const l = Math.hypot(m[0], m[1]);
      return [m[0] / l, m[1] / l];
    };
    const na = blend(segN[i - 1]);
    const nb = blend(segN[i + 1]);
    const quad = [
      [x0, y0, d0, na, v],
      [x1, y0, d0, na, v],
      [x1, y1, d1, nb, v + segLen],
      [x0, y1, d1, nb, v + segLen],
    ] as const;
    // Winding so the face points along its normal (out of the profile).
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [x, y, z, nn, vv] = quad[k];
      pos.push(x, y, z);
      nor.push(0, nn[1], nn[0]);
      uv.push(x, vv);
    }
    v += segLen;
  }
  // End caps: the profile closed against the wall, triangulated.
  const contour = prof.map(([d, y]) => new THREE.Vector2(d, y));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const [x, sign] of [
    [x0, -1],
    [x1, 1],
  ] as const) {
    for (const t of tris) {
      // Face the cap outward (+x at the right end, -x at the left), whatever winding the triangulator used.
      const [a, b, c] = t.map((i) => contour[i]);
      const facesPlusX = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) > 0;
      const order = facesPlusX === sign > 0 ? t : [t[0], t[2], t[1]];
      for (const idx of order) {
        pos.push(x, contour[idx].y, contour[idx].x);
        nor.push(sign, 0, 0);
        uv.push(contour[idx].x, contour[idx].y);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.userData.shared = true;
  cache.set(key, geo);
  return geo;
}
