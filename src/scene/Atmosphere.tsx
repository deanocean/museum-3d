import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import { getRoom } from '../content/rooms';
import { useMuseum } from '../state/store';
import { THEMES } from './themes';

/** Fog follows the room the visitor is in, easing between rooms. */
export function Atmosphere() {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const fog = new THREE.FogExp2('#000000', 0);
    scene.fog = fog;
    return () => {
      scene.fog = null;
    };
  }, [scene]);

  const target = new THREE.Color();
  useFrame((_, delta) => {
    const fog = scene.fog as THREE.FogExp2 | null;
    if (!fog) return;
    const roomId = useMuseum.getState().currentRoomId;
    const spec = roomId ? THEMES[getRoom(roomId).theme].fog : undefined;
    const k = 1 - Math.exp(-delta * (spec?.ease ?? 1.5));
    fog.density += ((spec?.density ?? 0) - fog.density) * k;
    if (spec) fog.color.lerp(target.set(spec.color), k);
  });
  return null;
}
