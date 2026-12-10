import { useMemo } from 'react';
import * as THREE from 'three';
import { DECOR } from '../../../content/rooms/figurative';
import { Prop } from './parts';
import { delftPlate, wallMap } from './textures';

/**
 * The things that make the house lived in: a great oak cupboard, a wall map
 * over a bench, a small mirror, a pair of slippers kicked off by the kitchen
 * door (as in Hoogstraten's *The Slippers*); in the kitchen a rack of Delft
 * plates and a wooden pail. Positions come from DECOR in the room plan.
 */
export function Decor({ oak, ebony, brass }: { oak: THREE.Material; ebony: THREE.Material; brass: THREE.Material }) {
  const mats = useMemo(() => {
    const map = new THREE.MeshStandardMaterial({ map: wallMap(), roughness: 0.85 });
    const mirror = new THREE.MeshStandardMaterial({ color: '#77736a', metalness: 0.35, roughness: 0.3 });
    const slipper = new THREE.MeshStandardMaterial({ color: '#7a2a20', roughness: 0.55 });
    const sole = new THREE.MeshStandardMaterial({ color: '#2a2018', roughness: 0.8 });
    const plate = new THREE.MeshStandardMaterial({ map: delftPlate(), roughness: 0.2 });
    const cloth = new THREE.MeshStandardMaterial({ color: '#4d4540', roughness: 0.95, side: THREE.DoubleSide });
    const felt = new THREE.MeshStandardMaterial({ color: '#2e2926', roughness: 0.85 });
    return { map, mirror, slipper, sole, plate, cloth, felt };
  }, []);
  const slipperGeo = useMemo(() => {
    const g = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    g.scale(0.045, 0.045, 0.12);
    return g;
  }, []);
  const { kast, map, bench, mirror, slippers, plates, pail, pegs } = DECOR;
  const cloak = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.55, 1.1, 30, 20);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const t = (0.55 - y) / 1.1; // 0 at the peg, 1 at the hem
      // Gathered at the peg, falling open in folds below.
      p.setX(i, x * (0.35 + 0.65 * Math.min(1, t * 1.6)));
      p.setZ(i, 0.06 + Math.sin(x * 30) * 0.02 * t + t * 0.05);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <group>
      <Kast {...kast} oak={oak} brass={brass} />

      {/* The map over the bench, hung on two black rods. */}
      <group position={[map.at[0] + 0.012, map.y, map.at[1]]} rotation-y={Math.PI / 2}>
        <mesh material={mats.map} castShadow receiveShadow>
          <planeGeometry args={[map.w, map.h]} />
        </mesh>
        {[map.h / 2 + 0.015, -map.h / 2 - 0.015].map((y) => (
          <mesh key={y} position={[0, y, 0.015]} rotation-z={Math.PI / 2} material={ebony} castShadow>
            <cylinderGeometry args={[0.016, 0.016, map.w + 0.08, 12]} />
          </mesh>
        ))}
      </group>
      <group position={[bench.at[0], 0, bench.at[1]]} rotation-y={Math.PI / 2}>
        <mesh position={[0, 0.44, 0]} material={oak} castShadow receiveShadow>
          <boxGeometry args={[bench.length, 0.05, 0.34]} />
        </mesh>
        {[-1, 1].map((sx) => (
          <mesh key={sx} position={[sx * (bench.length / 2 - 0.1), 0.21, 0]} material={oak} castShadow receiveShadow>
            <boxGeometry args={[0.05, 0.42, 0.3]} />
          </mesh>
        ))}
        <mesh position={[0, 0.3, 0]} material={oak} castShadow>
          <boxGeometry args={[bench.length - 0.2, 0.06, 0.03]} />
        </mesh>
      </group>

      {/* A small mirror in an ebony frame. */}
      <group position={[mirror.at[0] + 0.03, mirror.y, mirror.at[1]]} rotation-y={Math.PI / 2}>
        <mesh material={ebony} castShadow>
          <boxGeometry args={[0.52, 0.66, 0.05]} />
        </mesh>
        <mesh position={[0, 0, 0.026]} material={mats.mirror}>
          <planeGeometry args={[0.38, 0.52]} />
        </mesh>
      </group>

      {/* A peg rail: a black hat and a dark cloak hung up on coming in. */}
      <group position={[pegs.at[0] + 0.01, pegs.y, pegs.at[1]]} rotation-y={Math.PI / 2}>
        <mesh material={oak} castShadow receiveShadow>
          <boxGeometry args={[0.8, 0.08, 0.025]} />
        </mesh>
        {[-0.25, 0, 0.25].map((x) => (
          <mesh key={x} position={[x, 0, 0.06]} rotation-x={Math.PI / 2} material={oak} castShadow>
            <cylinderGeometry args={[0.012, 0.015, 0.1, 8]} />
          </mesh>
        ))}
        <mesh geometry={cloak} material={mats.cloth} position={[-0.2, -0.52, 0]} castShadow receiveShadow />
        <group position={[0.25, 0.04, 0.12]} rotation={[0.25, 0, 0.1]}>
          <mesh material={mats.felt} castShadow>
            <cylinderGeometry args={[0.1, 0.11, 0.17, 24]} />
          </mesh>
          <mesh position={[0, -0.08, 0]} material={mats.felt} castShadow receiveShadow>
            <cylinderGeometry args={[0.24, 0.24, 0.012, 32]} />
          </mesh>
        </group>
      </group>

      {/* Slippers left by the kitchen door, one tipped over. */}
      <group position={[slippers.at[0], 0, slippers.at[1]]} scale={1.5}>
        <mesh geometry={slipperGeo} material={mats.slipper} position={[0, 0.005, 0]} rotation-y={0.6} scale={[1, 0.8, 1]} castShadow receiveShadow />
        <mesh geometry={slipperGeo} material={mats.slipper} position={[0.16, 0.03, 0.12]} rotation={[0, -0.9, 1.3]} scale={[1, 0.8, 1]} castShadow receiveShadow />
      </group>

      {/* Kitchen: a shelf of Delft plates on the north wall, a pail on the floor. */}
      <group position={[plates.at[0], plates.y, plates.at[1]]}>
        <mesh position={[0, 0, 0.1]} material={oak} castShadow receiveShadow>
          <boxGeometry args={[1.15, 0.03, 0.2]} />
        </mesh>
        <mesh position={[0, 0.06, 0.19]} material={oak} castShadow>
          <boxGeometry args={[1.15, 0.02, 0.012]} />
        </mesh>
        {[-0.42, -0.14, 0.14, 0.42].map((x, i) => (
          <mesh key={x} position={[x, 0.15 - (i % 2) * 0.02, 0.05]} rotation-x={Math.PI / 2 - 0.22} material={mats.plate} castShadow receiveShadow>
            <cylinderGeometry args={[0.13 - (i % 2) * 0.02, 0.12 - (i % 2) * 0.02, 0.012, 32]} />
          </mesh>
        ))}
      </group>
      <Prop id="wooden_bucket_02" position={[pail.at[0], 0, pail.at[1]]} scale={0.7} rotation-y={0.4} />
    </group>
  );
}

/** A Dutch cupboard (kast): two tiers of panelled doors, a heavy cornice, bun feet. */
function Kast({ at, width, depth, height, oak, brass }: { at: readonly [number, number]; width: number; depth: number; height: number; oak: THREE.Material; brass: THREE.Material }) {
  const body = height - 0.35;
  return (
    <group position={[at[0], 0, at[1]]} rotation-y={-Math.PI / 2}>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * (width / 2 - 0.08), 0.06, sz * (depth / 2 - 0.08)]} material={oak} castShadow>
            <sphereGeometry args={[0.07, 12, 8]} />
          </mesh>
        )),
      )}
      <mesh position={[0, 0.12 + body / 2, 0]} material={oak} castShadow receiveShadow>
        <boxGeometry args={[width, body, depth]} />
      </mesh>
      {/* Cornice: stepped out in three. */}
      {[0, 1, 2].map((k) => (
        <mesh key={k} position={[0, 0.12 + body + 0.04 + k * 0.07, 0.02 + k * 0.025]} material={oak} castShadow receiveShadow>
          <boxGeometry args={[width + 0.06 + k * 0.06, 0.07, depth + 0.04 + k * 0.05]} />
        </mesh>
      ))}
      {/* Panels and mouldings on the front (+z toward the room after the turn). */}
      {[0.32, 0.76].map((fy) =>
        [-1, 1].map((sx) => (
          <group key={`${fy}${sx}`} position={[sx * width * 0.25, 0.12 + body * fy, depth / 2]}>
            <mesh position={[0, 0, 0.015]} material={oak} castShadow receiveShadow>
              <boxGeometry args={[width * 0.38, body * 0.36, 0.03]} />
            </mesh>
            <mesh position={[0, 0, 0.04]} material={oak} castShadow receiveShadow>
              <boxGeometry args={[width * 0.26, body * 0.24, 0.03]} />
            </mesh>
            <mesh position={[-sx * width * 0.2, 0, 0.05]} material={brass}>
              <sphereGeometry args={[0.018, 10, 8]} />
            </mesh>
          </group>
        )),
      )}
      <mesh position={[0, 0.12 + body * 0.54, depth / 2 + 0.025]} material={oak} castShadow>
        <boxGeometry args={[width, 0.06, 0.05]} />
      </mesh>
    </group>
  );
}
