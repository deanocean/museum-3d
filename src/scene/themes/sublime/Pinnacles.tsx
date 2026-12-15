import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { SEA_LEVEL } from './CloudSea';
import { meltIntoCloud } from './lowFog';
import { rng } from './terrain';
import { useRock } from './ScannedRock';
import { PineGroup, type Planted } from './Trees';

/**
 * Rock towers standing up out of the cloud round the ridge, as in
 * Friedrich's painting (the Elbe sandstone), with pines on their crowns.
 * Placed by hand: a crowd of them before the
 * summit (the painting's own view), dark ones against the sunset in the west,
 * low drowned ones on the storm side, and a few close to the ridge for scale.
 *
 * [x, z, radius, height of the crown above the cloud tops], local plan, metres.
 */
export const TOWERS: readonly (readonly [number, number, number, number])[] = [
  // North, before the summit: kept below the summit's eye, as in the painting.
  [-13, -46, 1.6, 10],
  [-6.5, -52, 1.1, 7.5],
  [8.5, -47, 1.8, 11.5],
  [15, -55, 1.4, 7],
  [-21, -56, 1.3, 6],
  [2.5, -60, 1.9, 8.5],
  [-9, -64, 1.6, 5],
  // West, against the sun.
  [-17, -3.5, 1.3, 15],
  [-22, -21.5, 1.7, 17],
  [-14, -26, 1.0, 11],
  [-25, -9, 1.4, 12],
  // East, low in the storm.
  [17, -12, 1.5, 8],
  [21, -29, 1.8, 9],
  // Close by the ridge.
  [-10.5, -29, 1.15, 14],
  [9, -6, 1.0, 12],
  [11.5, -35, 1.3, 12.5],
  // South, seen looking back from the summit.
  [-10, 7, 1.4, 12],
  [11, 4, 1.6, 13],
];

/**
 * Each tower is one scanned cliff (Poly Haven namaqualand_cliff_02, its
 * long side stood upright and thinned) with one or two shorter shafts
 * fused to it, each turned and leaning its own way, so no two formations
 * read alike. The scan's own fractures and grain do the weathering.
 */
function formations() {
  const random = rng(1813);
  const shafts: { x: number; z: number; height: number; width: number; turn: number; tiltX: number; tiltZ: number }[] = [];
  for (const [x, z, r, above] of TOWERS) {
    const height = above - SEA_LEVEL + 8;
    const parts = 1 + Math.floor(random() * 3);
    for (let i = 0; i < parts; i++) {
      const a = random() * Math.PI * 2;
      const off = i === 0 ? 0 : r * (0.7 + random() * 0.5);
      shafts.push({
        x: x + Math.cos(a) * off,
        z: z + Math.sin(a) * off,
        // Companions stand lower, by a third to two thirds of the tower's rise above the cloud.
        height: i === 0 ? height : height - above * (0.3 + random() * 0.4),
        width: r * 2 * (i === 0 ? 1 : 0.6 + random() * 0.3),
        turn: random() * Math.PI * 2,
        tiltX: (random() - 0.5) * 0.12,
        tiltZ: (random() - 0.5) * 0.12,
      });
    }
  }
  return shafts;
}

export function Pinnacles() {
  const rock = useRock('namaqualand_cliff_02', { upright: true, keep: 0.18 });
  const built = useMemo(() => {
    if (!rock) return null;
    const material = rock.material.clone();
    // The scan is a warm granite; cooled and darkened toward Friedrich's sandstone in shade.
    material.color.set('#8f8c87');
    meltIntoCloud(material);
    const shafts = formations();
    const mesh = new THREE.InstancedMesh(rock.geometry, material, shafts.length);
    const dummy = new THREE.Object3D();
    const crowns: Planted[] = [];
    const random = rng(77);
    shafts.forEach((sh, i) => {
      const k = sh.width / Math.max(rock.size.x, rock.size.z);
      dummy.position.set(sh.x, SEA_LEVEL - 8, sh.z);
      dummy.rotation.set(sh.tiltX, sh.turn, sh.tiltZ);
      dummy.scale.set(k, sh.height / rock.size.y, k);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      // Pines: a few on the crown, off its middle, in a little group, or none.
      const n = Math.floor(random() * 4);
      const crown = rock.crown.clone().applyMatrix4(dummy.matrix);
      const across = (rock.size.x + rock.size.z) * 0.12 * k;
      for (let p = 0; p < n; p++) {
        const a = random() * Math.PI * 2;
        const d = across * (0.3 + random() * 0.7);
        crowns.push({ at: new THREE.Vector3(crown.x + Math.cos(a) * d, crown.y - 1.0 - random() * 0.8, crown.z + Math.sin(a) * d), height: 1.2 + random() * 2.6, turn: random() * Math.PI * 2 });
      }
    });
    mesh.computeBoundingSphere();
    mesh.userData.bake = 'skip';
    return { mesh, material, crowns };
  }, [rock]);
  useEffect(() => () => built?.material.dispose(), [built]);
  if (!built) return null;
  return (
    <group userData={{ bake: 'skip' }}>
      <primitive object={built.mesh} />
      <PineGroup planted={built.crowns} />
    </group>
  );
}
