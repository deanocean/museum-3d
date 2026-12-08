import type { Vec2 } from '../content/types';
import { useMuseum } from '../state/store';
import { portalForWorld } from '../world/portals';

/**
 * Moving the visitor between the museum and a painted world. The player
 * controller owns the visitor's position; others ask it to move them here.
 */
interface Teleport {
  position: Vec2;
  yaw: number;
}

let pending: Teleport | null = null;
let leaving = false;

export function requestTeleport(t: Teleport) {
  pending = t;
}

/** The teleport asked for since the last frame, if any (the player controller takes it). */
export function takeTeleport(): Teleport | null {
  const t = pending;
  pending = null;
  return t;
}

/** How long the fade to dark takes before the visitor is back in the room, ms. */
const FADE_IN = 420;

/**
 * Leaves the painted world: a soft fade, and the visitor stands again on the
 * painter's spot in the hall, facing the painting they came out of.
 */
export function leavePaintingWorld() {
  const id = useMuseum.getState().paintingWorld;
  if (!id || leaving) return;
  const portal = portalForWorld(id);
  if (!portal) return;
  leaving = true;
  useMuseum.setState({ veil: true });
  setTimeout(() => {
    requestTeleport({ position: portal.painterSpot, yaw: portal.facingYaw });
    useMuseum.setState({ paintingWorld: null });
    setTimeout(() => {
      useMuseum.setState({ veil: false });
      leaving = false;
    }, 120);
  }, FADE_IN);
}

/**
 * Stepping through the glass: a breath of warm light washes over the view
 * and clears, as if passing through the painting's own light. (It also
 * covers the moment the world behind the canvas takes to wake up.)
 */
export function passThroughLight() {
  const el = document.createElement('div');
  el.style.cssText =
    'position:fixed;inset:0;pointer-events:none;z-index:20;' +
    'background:radial-gradient(ellipse at 50% 45%, rgba(255,244,222,0.95), rgba(244,222,180,0.85) 60%, rgba(214,186,140,0.75));' +
    'opacity:0;transition:opacity 160ms ease-out;';
  document.body.appendChild(el);
  requestAnimationFrame(() => {
    el.style.opacity = '0.85';
    setTimeout(() => {
      el.style.transition = 'opacity 900ms ease-in';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 950);
    }, 260);
  });
}
