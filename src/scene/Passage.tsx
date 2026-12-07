import { useMemo } from 'react';
import * as THREE from 'three';
import { plaster } from '../lib/proceduralTextures';
import { metricPlane } from '../lib/uvPlane';
import type { Passage as PassageData } from '../world/world';

/**
 * A short vaulted-free corridor between two doorways: dim plaster walls and a
 * dark stone floor, so stepping through reads as a threshold between worlds.
 */
export function Passage({ passage }: { passage: PassageData }) {
  const { a, b, width, height, length, rotationY } = passage;
  const mats = useMemo(() => {
    const t = plaster('#b3a998', 5, 0.08);
    return {
      wall: new THREE.MeshStandardMaterial({ map: t.map, roughnessMap: t.roughness, roughness: 1 }),
      floor: new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.45 }),
    };
  }, []);
  const side = useMemo(() => metricPlane(length, height, 2.5), [length, height]);
  const cap = useMemo(() => metricPlane(width, length, 2.5), [width, length]);
  const mid: [number, number, number] = [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2];

  return (
    <group position={mid} rotation-y={rotationY}>
      {/* Local frame: +z runs from a to b. */}
      <mesh geometry={cap} material={mats.floor} rotation-x={-Math.PI / 2} receiveShadow />
      <mesh geometry={cap} material={mats.wall} position-y={height} rotation-x={Math.PI / 2} />
      <mesh geometry={side} material={mats.wall} position={[width / 2, height / 2, 0]} rotation-y={-Math.PI / 2} receiveShadow />
      <mesh geometry={side} material={mats.wall} position={[-width / 2, height / 2, 0]} rotation-y={Math.PI / 2} receiveShadow />
      <pointLight position={[0, height - 0.35, 0]} color="#ffe2c0" intensity={9} distance={7} decay={2} />
    </group>
  );
}
