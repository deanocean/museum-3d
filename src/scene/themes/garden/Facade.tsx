import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { GARDEN } from '../../../content/rooms/garden';
import { scannedMaterial } from '../../../lib/scannedMaterial';
import { plaster } from '../../../lib/proceduralTextures';

/**
 * The museum's outer wall, behind the harbour: the door the visitor came
 * through, in a warm plastered wall with pilasters and a cornice, as the
 * lobby's own inside. From the quay, turning back, this is what they see,
 * the wall running off both ways into the mist. Garden-local frame, the
 * door's sill at the lobby's level (y 0 here; the caller lifts it off the
 * garden's floor).
 */
export function HarbourFacade({ width: doorW, height: doorH }: { width: number; height: number }) {
  const z = GARDEN.harbour.terrace.z1;
  const mats = useMemo(() => {
    const wall = plaster('#ece6da', 3, 0.05);
    return {
      wall: scannedMaterial('white_plaster_02', { uvTile: 0.4, color: '#e4dccb', useColorMap: false, normalScale: 0.5, aoIntensity: 0.25 }, { map: wall.map, roughnessMap: wall.roughness }),
      stone: new THREE.MeshStandardMaterial({ color: '#d4c8b2', roughness: 0.75 }),
      shade: new THREE.MeshStandardMaterial({ color: '#bfb39d', roughness: 0.8 }),
      glow: new THREE.MeshBasicMaterial({ color: '#c9b693', fog: false }),
    };
  }, []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  const geo = useMemo(() => {
    const W = FACADE.width / 2;
    const bottom = -3;
    const top = FACADE.height;
    // The wall, with the doorway through it (its reveals show the wall's thickness).
    const shape = new THREE.Shape();
    shape.moveTo(-W, bottom);
    shape.lineTo(W, bottom);
    shape.lineTo(W, top);
    shape.lineTo(-W, top);
    shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-doorW / 2, 0);
    hole.lineTo(-doorW / 2, doorH);
    hole.lineTo(doorW / 2, doorH);
    hole.lineTo(doorW / 2, 0);
    hole.closePath();
    shape.holes.push(hole);
    const wall = new THREE.ExtrudeGeometry(shape, { depth: FACADE.depth, bevelEnabled: false });
    // A stone surround about the door: jambs and a lintel standing a little proud of the wall.
    const f = 0.32;
    const surround = new THREE.Shape();
    surround.moveTo(-doorW / 2 - f, 0);
    surround.lineTo(doorW / 2 + f, 0);
    surround.lineTo(doorW / 2 + f, doorH + f * 1.2);
    surround.lineTo(-doorW / 2 - f, doorH + f * 1.2);
    surround.closePath();
    const opening = new THREE.Path();
    opening.moveTo(-doorW / 2, 0);
    opening.lineTo(-doorW / 2, doorH);
    opening.lineTo(doorW / 2, doorH);
    opening.lineTo(doorW / 2, 0);
    opening.closePath();
    surround.holes.push(opening);
    const frame = new THREE.ExtrudeGeometry(surround, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
    return { wall, frame };
  }, [doorW, doorH]);

  // Pilasters either side of the door and on along the wall; a plinth, a frieze and a cornice right across.
  const pilasters = [-12.6, -7.6, -2.6, 2.6, 7.6, 12.6];
  const W = FACADE.width;
  return (
    // Built facing +z, turned to face the quay (the visitor looks toward +z at it).
    <group position={[0, 0, z]} rotation-y={Math.PI}>
      <mesh geometry={geo.wall} material={mats.wall} position-z={-FACADE.depth} />
      <mesh geometry={geo.frame} material={mats.stone} />
      {/* Behind the doorway, the lobby's warm light: the hill the wall stands in never shows through it. */}
      <mesh material={mats.glow} position={[0, doorH / 2, -FACADE.depth - 0.02]}>
        <planeGeometry args={[doorW + 0.2, doorH + 0.2]} />
      </mesh>
      {/* Plinth: a darker stone base where the wall meets the ground. */}
      <mesh material={mats.shade} position={[0, -1.2, 0.08]}>
        <boxGeometry args={[W, 2.4, 0.16]} />
      </mesh>
      {pilasters.map((x) => (
        <group key={x} position-x={x}>
          <mesh material={mats.stone} position={[0, (FACADE.height - 1.2) / 2, 0.1]}>
            <boxGeometry args={[0.7, FACADE.height - 1.2, 0.2]} />
          </mesh>
          {/* Base and capital. */}
          <mesh material={mats.stone} position={[0, 0.15, 0.13]}>
            <boxGeometry args={[0.86, 0.3, 0.26]} />
          </mesh>
          <mesh material={mats.stone} position={[0, FACADE.height - 1.32, 0.14]}>
            <boxGeometry args={[0.86, 0.24, 0.28]} />
          </mesh>
        </group>
      ))}
      {/* Entablature: architrave, frieze, and a cornice that throws a line of shadow. */}
      <mesh material={mats.stone} position={[0, FACADE.height - 1.05, 0.12]}>
        <boxGeometry args={[W, 0.3, 0.24]} />
      </mesh>
      <mesh material={mats.wall} position={[0, FACADE.height - 0.6, 0.06]}>
        <boxGeometry args={[W, 0.6, 0.12]} />
      </mesh>
      <mesh material={mats.stone} position={[0, FACADE.height - 0.2, 0.25]}>
        <boxGeometry args={[W, 0.22, 0.5]} />
      </mesh>
      <mesh material={mats.stone} position={[0, FACADE.height + 0.02, 0.36]}>
        <boxGeometry args={[W, 0.22, 0.72]} />
      </mesh>
    </group>
  );
}

const FACADE = { width: 30, height: 7.2, depth: 0.6 };
