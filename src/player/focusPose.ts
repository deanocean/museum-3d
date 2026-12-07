import * as THREE from 'three';
import type { PlacedPainting } from '../world/world';

/** Width of the info card on the right of the screen in focus mode, px. Keep in sync with ui/InfoCard. */
export const INFO_CARD_WIDTH = 400;

export interface FocusView {
  /** Camera position looking straight at the work, fitted to the free part of the screen. */
  position: THREE.Vector3;
  target: THREE.Vector3;
  /** Distance from the canvas at zoom 1. */
  distance: number;
  /** Painting's right and normal, world space. */
  right: THREE.Vector3;
  normal: THREE.Vector3;
}

/**
 * Where the camera should stand to view a painting whole, centred in the part
 * of the screen the info card leaves free. Pan (metres on the canvas) and zoom
 * (1 = whole work) let the visitor study the brushwork.
 */
export function focusView(
  p: PlacedPainting,
  camera: THREE.PerspectiveCamera,
  viewport: { width: number; height: number },
  zoom = 1,
  pan: { x: number; y: number } = { x: 0, y: 0 },
): FocusView {
  const centre = new THREE.Vector3(...p.position);
  const normal = new THREE.Vector3(p.normal[0], 0, p.normal[1]).normalize();
  const right = new THREE.Vector3(Math.cos(p.rotationY), 0, -Math.sin(p.rotationY));
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const freeWidth = Math.max(320, viewport.width - INFO_CARD_WIDTH);
  const fill = 0.78;
  const dH = (p.heightM + 0.3) / (fill * 2 * tanHalf);
  const dW = (p.widthM + 0.3) / (fill * 2 * tanHalf * (freeWidth / viewport.height));
  const distance = Math.max(dH, dW, 0.6);
  const d = Math.max(distance / zoom, 0.18);
  const visibleH = 2 * d * tanHalf;
  // Move the camera right by half the card so the work sits centred in the free area.
  const shift = (INFO_CARD_WIDTH / 2) * (visibleH / viewport.height);
  const target = centre
    .clone()
    .addScaledVector(right, shift + pan.x)
    .add(new THREE.Vector3(0, pan.y, 0))
    .addScaledVector(normal, 0.045);
  const position = target.clone().addScaledVector(normal, d);
  return { position, target, distance, right, normal };
}
