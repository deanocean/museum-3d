import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Vec2 } from '../../content/types';

/**
 * A fluted Roman Doric column for the rotunda's corners: a square plinth and
 * an Attic base (torus, scotia, torus), a shaft with twenty shallow flutes
 * and a slight entasis, and a capital of necking, echinus and square abacus.
 * Its top meets the underside of the wall entablature.
 */
const SHAFT_R = 0.3;
const FLUTES = 20;

interface Dims {
  base: number;
  capital: number;
  top: number;
}

/** Lathe profile helper: points as (radius, height) from the bottom up. */
function lathe(points: [number, number][], segments = 64): THREE.LatheGeometry {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

function arc(cr: number, cy: number, rr: number, ry: number, from: number, to: number, steps = 8): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    out.push([cr + Math.cos(a) * rr, cy + Math.sin(a) * ry]);
  }
  return out;
}

/** Attic base over the plinth: lower torus, a fillet, the scotia, a fillet, the upper torus. */
function baseGeometry(): THREE.LatheGeometry {
  const R = SHAFT_R;
  const p: [number, number][] = [
    [0, 0],
    [R + 0.12, 0],
    ...arc(R + 0.06, 0.07, 0.07, 0.07, -Math.PI / 2, Math.PI / 2, 10),
    [R + 0.04, 0.15],
    ...arc(R + 0.06, 0.2, 0.05, 0.05, -Math.PI / 2, -(3 * Math.PI) / 2, 8).map(([r, y]): [number, number] => [r - 0.03, y]),
    [R + 0.04, 0.25],
    ...arc(R + 0.02, 0.29, 0.045, 0.045, -Math.PI / 2, Math.PI / 2, 8),
    [R + 0.01, 0.335],
    [R, 0.36],
    [0, 0.36],
  ];
  return lathe(p);
}

/** Capital: astragal and necking, echinus (quarter round), with the square abacus added separately. */
function capitalGeometry(): THREE.LatheGeometry {
  const R = SHAFT_R * 0.88;
  const p: [number, number][] = [
    [0, 0],
    [R, 0],
    ...arc(R, 0.03, 0.03, 0.03, -Math.PI / 2, Math.PI / 2, 6),
    [R, 0.06],
    [R, 0.2],
    [R + 0.02, 0.21],
    [R + 0.02, 0.23],
    ...arc(R + 0.02, 0.23, 0.1, 0.1, -Math.PI / 2, 0, 8).map(([r, y]): [number, number] => [r, y + 0.1]),
    [R + 0.12, 0.34],
    [0, 0.34],
  ];
  return lathe(p);
}

/** The shaft, fluted, tapering by a tenth above its lower third. */
function shaftGeometry(height: number): THREE.BufferGeometry {
  const seg = FLUTES * 8;
  const geo = new THREE.CylinderGeometry(1, 1, height, seg, 24, true);
  geo.translate(0, height / 2, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = v.y / height;
    const taper = t < 0.33 ? 1 : 1 - 0.1 * ((t - 0.33) / 0.67) ** 1.5;
    const r = SHAFT_R * taper;
    // Flutes stop short of either end of the shaft, as carved ones do.
    const end = Math.min(1, Math.min(v.y, height - v.y) / 0.12);
    const theta = Math.atan2(v.x, v.z);
    const f = (((theta / (2 * Math.PI)) * FLUTES) % 1 + 1) % 1;
    const w = (f - 0.5) / 0.42;
    const depth = Math.abs(w) < 1 ? Math.sqrt(1 - w * w) * 0.028 * r * 3.3 * end : 0;
    const k = (r - depth) / Math.hypot(v.x, v.z);
    pos.setXYZ(i, v.x * k, v.y, v.z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

export function useColumnGeometry(wallHeight: number) {
  const dims: Dims = { base: 0.42, capital: 0.44, top: wallHeight - 0.96 };
  const geos = useMemo(
    () => ({
      base: baseGeometry(),
      capital: capitalGeometry(),
      shaft: shaftGeometry(dims.top - dims.capital - dims.base),
    }),
    [dims.top, dims.capital, dims.base],
  );
  useEffect(() => () => Object.values(geos).forEach((g) => g.dispose()), [geos]);
  return { geos, dims };
}

export function Column({
  at,
  material,
  geos,
  dims,
}: {
  at: Vec2;
  material: THREE.Material;
  geos: ReturnType<typeof useColumnGeometry>['geos'];
  dims: Dims;
}) {
  // Square parts face the room's centre.
  const yaw = Math.atan2(at[0], at[1]);
  return (
    <group position={[at[0], 0, at[1]]} rotation-y={yaw}>
      <mesh position-y={0.03} material={material} castShadow receiveShadow>
        <boxGeometry args={[0.86, 0.06, 0.86]} />
      </mesh>
      <mesh geometry={geos.base} position-y={0.06} material={material} castShadow receiveShadow />
      <mesh geometry={geos.shaft} position-y={dims.base} material={material} castShadow receiveShadow />
      <mesh geometry={geos.capital} position-y={dims.top - dims.capital} material={material} castShadow receiveShadow />
      <mesh position-y={dims.top - 0.05} material={material} castShadow receiveShadow>
        <boxGeometry args={[0.8, 0.1, 0.8]} />
      </mesh>
    </group>
  );
}
