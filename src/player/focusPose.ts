import * as THREE from 'three';
import { WORLD, type PlacedPainting } from '../world/world';

const freeCache = new Map<string, number>();

/** Clear floor in front of a painting, metres, before the ray meets a wall or obstacle. */
function freeDistance(p: PlacedPainting): number {
  const hit = freeCache.get(p.painting.id);
  if (hit !== undefined) return hit;
  const ox = p.position[0] + p.normal[0] * 0.1;
  const oz = p.position[2] + p.normal[1] * 0.1;
  const [dx, dz] = p.normal;
  let best = 50;
  for (const { a, b, low } of WORLD.colliders) {
    if (low) continue;
    // Ray (o + t·d) against segment (a + s·(b − a)).
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const denom = dx * ez - dz * ex;
    if (Math.abs(denom) < 1e-9) continue;
    const t = ((a[0] - ox) * ez - (a[1] - oz) * ex) / denom;
    const s = ((a[0] - ox) * dz - (a[1] - oz) * dx) / denom;
    if (t > 0 && s >= 0 && s <= 1) best = Math.min(best, t + 0.1);
  }
  freeCache.set(p.painting.id, best);
  return best;
}

/** Width of the info card on the right of the screen in focus mode, px, on a wide screen. */
export const INFO_CARD_WIDTH = 400;

/**
 * Where the info card sits in close view (ui/InfoCard reads the same): a
 * column on the right, narrower on a phone held sideways; on a phone held
 * upright, a sheet over the lower part of the screen.
 */
export function infoCardInset(viewport: { width: number; height: number }): { right: number; bottom: number } {
  if (viewport.width < 700 && viewport.height > viewport.width) return { right: 0, bottom: Math.round(viewport.height * 0.46) };
  if (viewport.width < 1100) return { right: Math.round(THREE.MathUtils.clamp(viewport.width * 0.4, 260, INFO_CARD_WIDTH)), bottom: 0 };
  return { right: INFO_CARD_WIDTH, bottom: 0 };
}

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
  const card = infoCardInset(viewport);
  const freeWidth = Math.max(240, viewport.width - card.right);
  const freeShare = (viewport.height - card.bottom) / viewport.height;
  const fill = 0.78;
  const dH = (p.heightM + 0.3) / (fill * 2 * tanHalf * freeShare);
  const dW = (p.widthM + 0.3) / (fill * 2 * tanHalf * (freeWidth / viewport.height));
  // Never back the camera through a wall or into the pool: accept a tighter fit instead.
  const distance = Math.min(Math.max(dH, dW, 0.6), Math.max(0.6, freeDistance(p) - 0.45));
  const d = Math.max(distance / zoom, 0.18);
  const visibleH = 2 * d * tanHalf;
  // Move the camera right (or down) by half the card so the work sits centred in the free area.
  const shift = (card.right / 2) * (visibleH / viewport.height);
  const drop = (card.bottom / 2) * (visibleH / viewport.height);
  const target = centre
    .clone()
    .addScaledVector(right, shift + pan.x)
    .add(new THREE.Vector3(0, pan.y - drop, 0))
    .addScaledVector(normal, 0.045);
  const position = target.clone().addScaledVector(normal, d);
  return { position, target, distance, right, normal };
}
