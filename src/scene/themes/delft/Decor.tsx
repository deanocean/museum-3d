import { useMemo } from 'react';
import * as THREE from 'three';
import { DECOR } from '../../../content/rooms/figurative';
import { Prop } from './parts';
import { delftPlate, wallMap } from './textures';

/**
 * The things that make the house lived in: a great oak cupboard, a wall map
 * over a bench, a hat and a cloak on the peg rail; in the kitchen a rack of Delft
 * plates and a wooden pail. Positions come from DECOR in the room plan.
 */
export function Decor({ oak, ebony, brass }: { oak: THREE.Material; ebony: THREE.Material; brass: THREE.Material }) {
  const mats = useMemo(() => {
    const map = new THREE.MeshStandardMaterial({ map: wallMap(), roughness: 0.85 });
    const plate = new THREE.MeshStandardMaterial({ map: delftPlate(), roughness: 0.2 });
    const cloth = new THREE.MeshStandardMaterial({ color: '#4d4540', roughness: 0.95, side: THREE.DoubleSide });
    const felt = new THREE.MeshStandardMaterial({ color: '#2e2926', roughness: 0.9, side: THREE.DoubleSide });
    return { map, plate, cloth, felt };
  }, []);
  const { kast, map, bench, plates, pail, pegs } = DECOR;
  // A wool cloak hung by its collar: gathered tight at the peg, falling open into deep vertical folds, the hem uneven.
  const cloak = useMemo(() => {
    const W = 36;
    const H = 28;
    const g = new THREE.PlaneGeometry(1, 1, W, H);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5; // across, 0…1
      const v = 0.5 - p.getY(i); // down, 0 at the collar, 1 at the hem
      const spread = 0.38 + 0.62 * Math.min(1, v * 1.4); // how far round the cloak has opened
      const phi = (u - 0.5) * Math.PI * spread;
      const r = 0.05 + 0.17 * Math.pow(v, 0.7);
      const fold = (0.022 * Math.sin(u * Math.PI * 9 + 0.6) + 0.01 * Math.sin(u * Math.PI * 23)) * Math.min(1, v * 2.2);
      const R = r + fold;
      const x = Math.sin(phi) * R;
      const z = Math.max(0.012, 0.03 + Math.cos(phi) * R - Math.cos((Math.PI * spread) / 2) * r);
      const hem = v > 0.9 ? (v - 0.9) * 10 * 0.03 * Math.sin(u * 17) : 0;
      p.setXYZ(i, x, -v * 1.08 + hem, z);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  // A 1660s felt hat: a low crown narrowing a little to its top, a wide brim turned up at the edge.
  const hat = useMemo(() => {
    const prof = [
      [0.205, 0.028], [0.2, 0.012], [0.17, 0.002], [0.11, 0], [0.104, 0.004], [0.098, 0.07], [0.09, 0.122], [0.07, 0.132], [0.0, 0.134],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(prof, 40);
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
        <mesh geometry={cloak} material={mats.cloth} position={[-0.25, 0.03, 0]} castShadow receiveShadow />
        <mesh geometry={hat} material={mats.felt} position={[0.25, 0.035, 0.1]} rotation={[0.35, 0, 0.12]} castShadow receiveShadow />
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
