import * as THREE from 'three';
import type { PlacedWorld } from '../../world/paintingWorlds';
import { VISITOR_EYE } from '../../world/paintingWorlds';

const NEAR = 0.05;
const FAR = 30;

/**
 * The painter's camera for a painted world, in world space: at the painter's
 * eye, looking along −z, with an off-centre frustum whose edges are the edges
 * of the canvas (the principal point need not be the middle of the picture).
 * Seen through it, every painted surface lands on its own pixel of the painting.
 */
export function painterCamera(w: PlacedWorld): THREE.PerspectiveCamera {
  const { imagePx, principalPx, focalPx } = w.def.camera;
  const [W, H] = imagePx;
  const [cx, cy] = principalPx;
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(w.eye[0], VISITOR_EYE, w.eye[1]);
  cam.near = NEAR;
  cam.far = FAR;
  cam.updateMatrixWorld(true);
  const k = NEAR / focalPx;
  // Image y runs down; camera y runs up.
  cam.projectionMatrix.makePerspective(-cx * k, (W - cx) * k, cy * k, -(H - cy) * k, NEAR, FAR);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  return cam;
}

/** The painter's view-projection matrix, for projecting the painting onto surfaces. */
export function painterViewProjection(cam: THREE.PerspectiveCamera): THREE.Matrix4 {
  return new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
}
