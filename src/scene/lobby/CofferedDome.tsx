import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

/**
 * The rotunda's coffered dome: a shallow elliptical vault springing from a
 * moulded ring above the cornice and rising to the oculus, its surface cut
 * into rings of stepped coffers that shrink toward the top (as in the
 * Pantheon), each with a small gilt rosette, and a plain band at the oculus.
 *
 * Positions are local to the room; y = 0 is the springing line.
 */
export interface DomeSpec {
  /** Radius of the springing circle. */
  radius: number;
  /** Height of the full ellipse above the springing line. */
  rise: number;
  /** Radius of the oculus at the top. */
  oculus: number;
  /** Coffer columns around the dome; a multiple of 8 keeps them on the octagon's axes. */
  columns: number;
}

/** Height of the oculus above the springing line. */
export function oculusHeight(spec: DomeSpec): number {
  const c = spec.oculus / spec.radius;
  return spec.rise * Math.sqrt(1 - c * c);
}

type V3 = [number, number, number];

/** A point on the dome at angle θ, elevation φ, pushed d metres outward into the shell. */
function domePoint(spec: DomeSpec, theta: number, phi: number, d = 0): V3 {
  const r = spec.radius * Math.cos(phi);
  const y = spec.rise * Math.sin(phi);
  // Outward normal of the ellipse in (r, y).
  let nr = Math.cos(phi) / spec.radius;
  let ny = Math.sin(phi) / spec.rise;
  const l = Math.hypot(nr, ny);
  nr /= l;
  ny /= l;
  const rr = r + nr * d;
  return [rr * Math.sin(theta), y + ny * d, rr * Math.cos(theta)];
}

function inwardNormal(spec: DomeSpec, theta: number, phi: number): THREE.Vector3 {
  const nr = Math.cos(phi) / spec.radius;
  const ny = Math.sin(phi) / spec.rise;
  return new THREE.Vector3(-nr * Math.sin(theta), -ny, -nr * Math.cos(theta)).normalize();
}

/** Elevation rings of the coffers: each ring about as tall (along the surface) as its coffers are wide. */
function cofferRings(spec: DomeSpec): { rings: number[]; top: number } {
  const phiTop = Math.acos(spec.oculus / spec.radius);
  const arc = (phi: number) => Math.hypot(spec.radius * Math.sin(phi), spec.rise * Math.cos(phi));
  const rings = [0.035];
  // Coffers run nearly to the oculus, leaving only a narrow plain ring at its lip.
  const limit = phiTop - 0.07;
  for (;;) {
    const phi = rings[rings.length - 1];
    const width = (spec.radius * Math.cos(phi) * 2 * Math.PI) / spec.columns;
    // Coffers a touch taller than wide read square from below.
    const next = phi + (width * 1.02) / arc(phi + 0.05);
    if (next > limit) break;
    rings.push(next);
  }
  return { rings, top: rings[rings.length - 1] };
}

interface Rect {
  t0: number;
  t1: number;
  p0: number;
  p1: number;
  d: number;
}

/**
 * Builds the coffered part of the dome as flat-shaded quads, and the poses of
 * the rosettes at the back of every coffer.
 */
function buildCoffers(spec: DomeSpec): { geometry: THREE.BufferGeometry; rosettes: THREE.Matrix4[]; top: number } {
  const { rings, top } = cofferRings(spec);
  const pos: number[] = [];
  const uv: number[] = [];
  const rosettes: THREE.Matrix4[] = [];
  const dt = (2 * Math.PI) / spec.columns;
  const tmp = new THREE.Vector3();

  const quad = (a: V3, b: V3, c: V3, e: V3, inward: THREE.Vector3) => {
    // Wind so the face looks into the dome.
    const ab = tmp.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const ac = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = ab.clone().cross(ac);
    const pts = n.dot(inward) >= 0 ? [a, b, c, a, c, e] : [a, c, b, a, e, c];
    for (const p of pts) {
      pos.push(...p);
      // Planar UVs in metres: plaster texture only needs a steady scale.
      uv.push((p[0] + p[2]) / 3, p[1] / 3);
    }
  };
  /** The four faces joining an outer rectangle to an inner one. */
  const ring = (o: Rect, i: Rect, inward: THREE.Vector3) => {
    const P = (r: Rect, t: number, p: number) => domePoint(spec, t, p, r.d);
    quad(P(o, o.t0, o.p0), P(o, o.t1, o.p0), P(i, i.t1, i.p0), P(i, i.t0, i.p0), inward); // bottom
    quad(P(o, o.t1, o.p0), P(o, o.t1, o.p1), P(i, i.t1, i.p1), P(i, i.t1, i.p0), inward); // right
    quad(P(o, o.t1, o.p1), P(o, o.t0, o.p1), P(i, i.t0, i.p1), P(i, i.t1, i.p1), inward); // top
    quad(P(o, o.t0, o.p1), P(o, o.t0, o.p0), P(i, i.t0, i.p0), P(i, i.t0, i.p1), inward); // left
  };

  for (let k = 0; k < rings.length - 1; k++) {
    const p0 = rings[k];
    const p1 = rings[k + 1];
    const pm = (p0 + p1) / 2;
    const cellW = spec.radius * Math.cos(pm) * dt; // metres
    // Insets in metres, turned into angles along each direction.
    const toT = (m: number) => m / (spec.radius * Math.cos(pm));
    const arcLen = Math.hypot(spec.radius * Math.sin(pm), spec.rise * Math.cos(pm));
    const toP = (m: number) => m / arcLen;
    const rib = cellW * 0.11;
    const step = cellW * 0.07;
    const depth = cellW * 0.13;
    for (let c = 0; c < spec.columns; c++) {
      const t0 = c * dt + dt / 2; // ribs on the octagon's axes, coffers between
      const t1 = t0 + dt;
      const inward = inwardNormal(spec, (t0 + t1) / 2, pm);
      const cell: Rect = { t0, t1, p0, p1, d: 0 };
      const inset = (r: Rect, mt: number, mBottom: number, mTop: number, d: number): Rect => ({
        t0: r.t0 + toT(mt),
        t1: r.t1 - toT(mt),
        // Seen from below, the upper sill of each step is cut deeper, the lower shallower (the Pantheon's foreshortening).
        p0: r.p0 + toP(mBottom),
        p1: r.p1 - toP(mTop),
        d,
      });
      const o = inset(cell, rib, rib, rib, 0);
      const s1 = inset(o, step * 0.6, step * 0.35, step * 0.9, depth * 0.5);
      const l1 = inset(s1, step * 0.45, step * 0.45, step * 0.45, depth * 0.5);
      const s2 = inset(l1, step * 0.6, step * 0.35, step * 0.9, depth);
      // Rib faces around the coffer.
      ring(cell, o, inward);
      ring(o, s1, inward);
      ring(s1, l1, inward);
      ring(l1, s2, inward);
      // Back panel.
      const P = (t: number, p: number) => domePoint(spec, t, p, s2.d);
      quad(P(s2.t0, s2.p0), P(s2.t1, s2.p0), P(s2.t1, s2.p1), P(s2.t0, s2.p1), inward);

      const tm = (s2.t0 + s2.t1) / 2;
      const pc = (s2.p0 + s2.p1) / 2;
      const at = new THREE.Vector3(...domePoint(spec, tm, pc, s2.d - 0.005));
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), inwardNormal(spec, tm, pc));
      const size = cellW * 0.26;
      rosettes.push(new THREE.Matrix4().compose(at, q, new THREE.Vector3(size, size, size)));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return { geometry, rosettes, top };
}

/** Smooth bands of the dome between two elevations (below and above the coffers). */
function plainBand(spec: DomeSpec, from: number, to: number, steps: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const phi = from + ((to - from) * i) / steps;
    pts.push(new THREE.Vector2(spec.radius * Math.cos(phi), spec.rise * Math.sin(phi)));
  }
  return new THREE.LatheGeometry(pts, spec.columns * 4);
}

/** A unit rosette: a domed boss inside a raised ring of petals, facing +y, about 1 across. */
function rosetteGeometry(): THREE.BufferGeometry {
  const prof: THREE.Vector2[] = [];
  const add = (r: number, y: number) => prof.push(new THREE.Vector2(r, y));
  add(0.5, 0);
  add(0.5, 0.06);
  add(0.42, 0.14);
  add(0.34, 0.1);
  add(0.3, 0.12);
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    add(0.24 * Math.cos(a), 0.12 + 0.2 * Math.sin(a));
  }
  return new THREE.LatheGeometry(prof.reverse(), 24);
}

/** A moulded ring at the springing line: a fillet, a torus and a small cove up into the dome. */
function springRing(radius: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const add = (dr: number, y: number) => pts.push(new THREE.Vector2(radius + dr, y));
  add(0.55, -0.02);
  add(0.04, -0.02);
  add(0.04, 0.03);
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 - (i / 8) * Math.PI;
    add(-0.02 + 0.09 * Math.cos(a), 0.12 + 0.09 * Math.sin(a));
  }
  add(0.0, 0.22);
  add(0.0, 0.26);
  return new THREE.LatheGeometry(pts, 192);
}

/** The lip of the oculus: a broad stone torus with a fillet and a bead stepping out onto the dome. */
function oculusLip(radius: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const add = (dr: number, y: number) => pts.push(new THREE.Vector2(radius + dr, y));
  add(0, 0.3);
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI / 2 + (i / 12) * Math.PI;
    add(0.18 + 0.18 * Math.cos(a), 0.12 + 0.18 * Math.sin(a));
  }
  add(0.2, -0.06);
  add(0.3, -0.06);
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI + (i / 6) * Math.PI;
    add(0.36 + 0.06 * Math.cos(a), -0.06 + 0.06 * Math.sin(a));
  }
  add(0.5, -0.02);
  return new THREE.LatheGeometry(pts, 128);
}

export function CofferedDome({ spec, y }: { spec: DomeSpec; y: number }) {
  const parts = useMemo(() => {
    const coffers = buildCoffers(spec);
    const phiTop = Math.acos(spec.oculus / spec.radius);
    return {
      ...coffers,
      lower: plainBand(spec, 0, 0.035, 2),
      upper: plainBand(spec, coffers.top, phiTop, 16),
      spring: springRing(spec.radius),
      lip: oculusLip(spec.oculus),
      rosette: rosetteGeometry(),
    };
  }, [spec]);
  const mats = useMemo(
    () => ({
      // Less sky fill than the walls: the coffers' relief comes from the bounce below, and even fill would flatten it.
      plaster: Object.assign(new THREE.MeshStandardMaterial({ color: '#e2d6c2', roughness: 0.92 }), { userData: { envScale: 0.45 } }),
      plasterBack: Object.assign(new THREE.MeshStandardMaterial({ color: '#e2d6c2', roughness: 0.92, side: THREE.DoubleSide }), { userData: { envScale: 0.45 } }),
      stone: new THREE.MeshStandardMaterial({ color: '#d9cfbc', roughness: 0.7, side: THREE.DoubleSide }),
      gilt: new THREE.MeshStandardMaterial({ color: '#b8924f', metalness: 0.85, roughness: 0.55, side: THREE.DoubleSide }),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const g of [parts.geometry, parts.lower, parts.upper, parts.spring, parts.lip, parts.rosette]) g.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    },
    [parts, mats],
  );
  const rosettes = useMemo(() => {
    const mesh = new THREE.InstancedMesh(parts.rosette, mats.gilt, parts.rosettes.length);
    parts.rosettes.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    return mesh;
  }, [parts, mats]);

  return (
    <group position-y={y}>
      <mesh geometry={parts.geometry} material={mats.plaster} receiveShadow />
      <mesh geometry={parts.lower} material={mats.plasterBack} />
      <mesh geometry={parts.upper} material={mats.plasterBack} />
      <mesh geometry={parts.spring} material={mats.stone} />
      <mesh geometry={parts.lip} material={mats.stone} position-y={oculusHeight(spec)} />
      <primitive object={rosettes} />
    </group>
  );
}
