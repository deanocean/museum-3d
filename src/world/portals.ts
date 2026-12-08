import type { Vec2 } from '../content/types';
import { PLACED_WORLDS, VISITOR_EYE, type PlacedWorld } from './paintingWorlds';
import { WORLD, type PlacedPainting } from './world';

/**
 * A painting that is a window into its world.
 *
 * The window and the painted world are joined by a scaled rigid map. In the
 * room there is one spot, the painter's spot, from which the window subtends
 * exactly the painter's field of view; standing there, the window shows the
 * painter's view, which is the painting. Every step in the room moves the
 * painter's eye `scale` times as far in the painted world, so the window
 * shows a little parallax, and walking up to the glass carries the eye up to
 * the painting's foreground: crossing is seamless, because on the far side
 * the visitor simply stands where the window was showing them.
 */
export interface Portal {
  world: PlacedWorld;
  window: PlacedPainting;
  /** Window centre, world. */
  centre: [number, number, number];
  /** Unit vectors: along the window to the viewer's right, and out of it into the room. */
  right: Vec2;
  normal: Vec2;
  /** Height of the painting's horizon in the room. */
  horizonY: number;
  /** Where to stand to see exactly what the painter saw. */
  painterSpot: Vec2;
  /** Painted-world metres per room metre. */
  scale: number;
  /** Yaw of a visitor facing the window. */
  facingYaw: number;
}

/** How close to the window the eye gets before crossing (the room's wall stops the body at 0.32 m). */
export const CROSSING_DISTANCE = 0.36;
/** How far in front of the painter's eye a visitor arrives in the painted world. */
const ARRIVAL = 0.42;
/** Keep this far in from the window's sides, so the window fills the view when crossing. */
const SIDE_MARGIN = 0.45;

function makePortal(world: PlacedWorld): Portal | null {
  const win = WORLD.paintings.find((p) => p.painting.id === world.def.paintingId);
  if (!win) return null;
  const { imagePx, principalPx, focalPx } = world.def.camera;
  const right: Vec2 = [Math.cos(win.rotationY), -Math.sin(win.rotationY)];
  const len = Math.hypot(win.normal[0], win.normal[1]);
  const normal: Vec2 = [win.normal[0] / len, win.normal[1] / len];
  const top = win.position[1] + win.heightM / 2;
  const horizonY = top - (principalPx[1] / imagePx[1]) * win.heightM;
  const across = (principalPx[0] / imagePx[0] - 0.5) * win.widthM;
  const distance = (win.widthM * focalPx) / imagePx[0];
  const painterSpot: Vec2 = [
    win.position[0] + right[0] * across + normal[0] * distance,
    win.position[2] + right[1] * across + normal[1] * distance,
  ];
  return {
    world,
    window: win,
    centre: win.position,
    right,
    normal,
    horizonY,
    painterSpot,
    scale: ARRIVAL / (distance - CROSSING_DISTANCE),
    facingYaw: Math.atan2(normal[0], normal[1]),
  };
}

export const PORTALS: readonly Portal[] = PLACED_WORLDS.map(makePortal).filter((p): p is Portal => p !== null);

/** The painted-world eye that matches a room eye, and the matching yaw. */
export function roomToPainted(portal: Portal, pos: Vec2, eyeY: number, yaw: number) {
  const dx = pos[0] - portal.painterSpot[0];
  const dz = pos[1] - portal.painterSpot[1];
  const a = dx * portal.right[0] + dz * portal.right[1];
  const b = dx * portal.normal[0] + dz * portal.normal[1];
  const s = portal.scale;
  const { eye } = portal.world;
  return {
    position: [eye[0] + a * s, eye[1] + b * s] as Vec2,
    eyeY: VISITOR_EYE + (eyeY - portal.horizonY) * s,
    yaw: yaw - portal.facingYaw,
  };
}

/** A visitor at the glass, inside its width, ready to step through. */
export function portalAt(pos: Vec2): Portal | null {
  for (const portal of PORTALS) {
    const dx = pos[0] - portal.centre[0];
    const dz = pos[1] - portal.centre[2];
    const along = dx * portal.right[0] + dz * portal.right[1];
    const out = dx * portal.normal[0] + dz * portal.normal[1];
    if (out > 0 && out < CROSSING_DISTANCE && Math.abs(along) < portal.window.widthM / 2 - SIDE_MARGIN) return portal;
  }
  return null;
}

export function portalForWorld(worldId: string): Portal | undefined {
  return PORTALS.find((p) => p.world.def.id === worldId);
}
