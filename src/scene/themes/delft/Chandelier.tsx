import { useMemo } from 'react';
import * as THREE from 'three';

/**
 * A Dutch brass chandelier, as in Vermeer's *Art of Painting*: a stem of
 * turned balls ending in a large polished sphere, six S-curved arms with
 * drip pans and unlit candles. Hangs from `position` (the ceiling).
 */
export function Chandelier({ position, brass }: { position: [number, number, number]; brass: THREE.Material }) {
  const { arm, stem } = useMemo(() => {
    // One arm: an S curve out from the sphere and up to the candle socket.
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.1, 0, 0),
      new THREE.Vector3(0.22, -0.08, 0),
      new THREE.Vector3(0.36, -0.02, 0),
      new THREE.Vector3(0.42, 0.12, 0),
      new THREE.Vector3(0.4, 0.2, 0),
    ]);
    const arm = new THREE.TubeGeometry(curve, 32, 0.011, 8, false);
    // The stem: a lathe of balls and collars.
    const pts: THREE.Vector2[] = [];
    const profile: [number, number][] = [
      [0.004, 0],
      [0.012, 0.02],
      [0.03, 0.05],
      [0.012, 0.09],
      [0.02, 0.13],
      [0.035, 0.17],
      [0.02, 0.21],
      [0.012, 0.3],
      [0.026, 0.33],
      [0.012, 0.36],
      [0.012, 0.6],
      [0.004, 0.62],
    ];
    for (const [r, y] of profile) pts.push(new THREE.Vector2(r, -y));
    const stem = new THREE.LatheGeometry(pts, 24);
    return { arm, stem };
  }, []);
  const wax = useMemo(() => new THREE.MeshStandardMaterial({ color: '#efe6cf', roughness: 0.6 }), []);
  const drop = 1.55;
  return (
    <group position={position}>
      {/* Chain and stem. */}
      <mesh position={[0, -0.45, 0]} material={brass}>
        <cylinderGeometry args={[0.006, 0.006, 0.9, 6]} />
      </mesh>
      <mesh geometry={stem} material={brass} position={[0, -0.9, 0]} scale={[1.4, 1.2, 1.4]} castShadow />
      <group position={[0, -drop, 0]}>
        <mesh material={brass} castShadow>
          <sphereGeometry args={[0.12, 32, 20]} />
        </mesh>
        <mesh material={brass} position={[0, -0.16, 0]} castShadow>
          <sphereGeometry args={[0.035, 16, 12]} />
        </mesh>
        {Array.from({ length: 6 }, (_, i) => (
          <group key={i} rotation-y={(i / 6) * Math.PI * 2}>
            <mesh geometry={arm} material={brass} castShadow />
            {/* Drip pan, socket and candle. */}
            <mesh position={[0.4, 0.2, 0]} material={brass} castShadow>
              <cylinderGeometry args={[0.055, 0.035, 0.012, 20]} />
            </mesh>
            <mesh position={[0.4, 0.23, 0]} material={brass}>
              <cylinderGeometry args={[0.016, 0.016, 0.05, 12]} />
            </mesh>
            <mesh position={[0.4, 0.255 + (0.16 - (i % 3) * 0.03) / 2, 0]} material={wax} castShadow>
              <cylinderGeometry args={[0.012, 0.013, 0.16 - (i % 3) * 0.03, 12]} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}
