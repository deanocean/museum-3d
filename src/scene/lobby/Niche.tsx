import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { pointOnWall, type Wall } from '../../lib/geometry';
// Shared scanned-prop loader; lives with the Delft theme that first needed it.
import { Prop } from '../themes/delft/parts';
import { sweepProfile, type P } from '../frameProfiles';

/**
 * A round-headed niche built out from a plain wall: a half-cylinder recess
 * under a half-dome, framed by a moulded stone surround whose inner face is
 * the niche's depth, with a marble bust on a pedestal inside, lit from above.
 * Built in the wall's frame (x along the wall, y up, z into the room).
 */
const W = 1.8;
const DEPTH = W / 2;
const SPRING = 3.0;
export const NICHE_WIDTH = W + 2 * 0.26;
const BAND = 0.26;

const SURROUND: P[] = [
  [0, 0],
  [0, 0.8],
  [0.06, 0.94],
  [0.16, 1],
  [0.3, 1],
  [0.34, 0.96],
  [0.62, 0.96],
  [0.66, 0.93],
  [0.95, 0.93],
  [1, 0.9],
  [1, 0],
];

export function Niche({ wall, offset, stone }: { wall: Wall; offset: number; stone: THREE.Material }) {
  const [x, z] = pointOnWall(wall, offset);
  const H = SPRING + W / 2;
  const geos = useMemo(() => {
    const r = W / 2;
    // Half-cylinder recess, open toward the room, centred on the frame's face.
    // A hair smaller than the opening, so its back never touches (and flickers against) the wall plane.
    const rr = r - 0.015;
    const back = new THREE.CylinderGeometry(rr, rr, SPRING, 48, 1, true, Math.PI / 2, Math.PI);
    back.translate(0, SPRING / 2, DEPTH);
    // Half-dome over it.
    const dome = new THREE.SphereGeometry(rr, 48, 16, Math.PI, Math.PI, 0, Math.PI / 2);
    dome.translate(0, SPRING, DEPTH);
    // Spandrels: the flat face between the arch and the square head of the surround.
    const s = new THREE.Shape();
    s.moveTo(-r, SPRING);
    s.lineTo(-r, H + 0.001);
    s.lineTo(r, H + 0.001);
    s.lineTo(r, SPRING);
    s.absarc(0, SPRING, r, 0, Math.PI, false);
    const spandrel = new THREE.ShapeGeometry(s, 32);
    spandrel.translate(0, 0, DEPTH);
    // Archivolt: a half-round moulding following the arch on the face.
    const arch = new THREE.TorusGeometry(r + 0.03, 0.035, 10, 48, Math.PI);
    arch.translate(0, SPRING, DEPTH + 0.01);
    const surround = sweepProfile(SURROUND, W, H + 0.4, BAND, DEPTH + 0.06);
    surround.translate(0, (H - 0.4) / 2, 0);
    return { back, dome, spandrel, arch, surround };
  }, [H]);
  useEffect(() => () => Object.values(geos).forEach((g) => g.dispose()), [geos]);
  const mats = useMemo(
    () => ({
      // The recess a shade warmer and darker than the stone, so it reads as depth.
      recess: new THREE.MeshStandardMaterial({ color: '#cbbda3', roughness: 0.85, side: THREE.BackSide }),
      plinth: new THREE.MeshStandardMaterial({ color: '#57504a', roughness: 0.3 }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  return (
    <group position={[x, 0, z]} rotation-y={wall.facingAngle}>
      <mesh geometry={geos.surround} material={stone} castShadow receiveShadow />
      {/* Curved recess lit live: the baked lightmap breaks up on its tight curve. */}
      <mesh geometry={geos.back} material={mats.recess} receiveShadow userData={{ bake: 'skip' }} />
      <mesh geometry={geos.dome} material={mats.recess} receiveShadow userData={{ bake: 'skip' }} />
      <mesh geometry={geos.spandrel} material={stone} receiveShadow />
      <mesh geometry={geos.arch} material={stone} castShadow />
      {/* Pedestal: dark marble, base and cap mouldings */}
      <group position-z={DEPTH * 0.95}>
        <mesh position-y={0.06} material={mats.plinth} castShadow receiveShadow>
          <boxGeometry args={[0.62, 0.12, 0.62]} />
        </mesh>
        <mesh position-y={0.66} material={mats.plinth} castShadow receiveShadow>
          <boxGeometry args={[0.46, 1.08, 0.46]} />
        </mesh>
        <mesh position-y={1.24} material={mats.plinth} castShadow receiveShadow>
          <boxGeometry args={[0.58, 0.08, 0.58]} />
        </mesh>
        <Prop id="marble_bust_01" position={[0, 1.31, 0]} scale={2} />
      </group>
      <BustLight y={H + 0.6} z={DEPTH + 1.6} target={[0, 1.8, DEPTH]} />
    </group>
  );
}

/** A soft warm spot from high in front, so the bust has a light side and a shadow side. */
function BustLight({ y, z, target }: { y: number; z: number; target: [number, number, number] }) {
  const light = useRef<THREE.SpotLight>(null);
  const t = useRef<THREE.Object3D>(null);
  useLayoutEffect(() => {
    if (light.current && t.current) light.current.target = t.current;
  }, []);
  return (
    <>
      <object3D ref={t} position={target} />
      <spotLight ref={light} position={[0.8, y, z]} color="#ffe8c8" intensity={70} angle={0.3} penumbra={0.8} decay={2} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.002} shadow-normalBias={0.02} />
    </>
  );
}
