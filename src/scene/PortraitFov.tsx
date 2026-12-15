import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';

/** Vertical field of view on a landscape screen (matches the Canvas camera). */
const BASE_FOV = 62;
/** Least horizontal view kept on a phone held upright, degrees. */
const MIN_HFOV = 52;
const MAX_FOV = 92;

/**
 * A phone held upright would see the galleries through a slot (about 30°
 * across at the usual field of view): widen the view upward until a fair
 * width of the room is in sight, short of a fish-eye.
 */
export function PortraitFov() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const { width, height } = useThree((s) => s.size);
  useEffect(() => {
    const aspect = width / height;
    const keepWide = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(MIN_HFOV / 2)) / aspect));
    const fov = THREE.MathUtils.clamp(keepWide, BASE_FOV, MAX_FOV);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }, [camera, width, height]);
  return null;
}
