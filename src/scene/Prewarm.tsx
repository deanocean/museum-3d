import { useEffect } from 'react';
import * as THREE from 'three';
import { ambience } from '../audio/ambience';
import { toWorld } from '../lib/geometry';
import { playerRig } from '../player/PlayerController';
import { useMuseum } from '../state/store';
import { WORLD } from '../world/world';
import { THEMES } from './themes';

/**
 * Loads still in flight anywhere (textures, models, bakes): every three.js
 * loader made without its own manager reports to the default one.
 */
let inFlight = 0;
let lastChange = performance.now();
{
  const m = THREE.DefaultLoadingManager;
  const start = m.itemStart.bind(m);
  const end = m.itemEnd.bind(m);
  const error = m.itemError.bind(m);
  m.itemStart = (url) => {
    inFlight++;
    lastChange = performance.now();
    start(url);
  };
  m.itemEnd = (url) => {
    inFlight = Math.max(0, inFlight - 1);
    lastChange = performance.now();
    end(url);
  };
  m.itemError = (url) => {
    lastChange = performance.now();
    error(url);
  };
}

const frames = (n: number) =>
  new Promise<void>((resolve) => {
    const step = () => (--n <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  });

/** Resolves once nothing has been loading for `calm` ms, or after `cap` ms whatever happens. */
async function settled(calm: number, cap: number) {
  const t0 = performance.now();
  while (performance.now() - t0 < cap) {
    if (inFlight === 0 && performance.now() - lastChange > calm) return;
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Every standpoint to draw once, world space. */
const VIEWS: [number, number, number, number][] = WORLD.rooms.flatMap((room) =>
  (THEMES[room.def.theme].warmViews ?? []).map(([x, z, yaw, pitch]) => {
    const [wx, wz] = toWorld([x, z], room.placement);
    return [wx, wz, yaw + room.placement.rotation, pitch] as [number, number, number, number];
  }),
);

/**
 * The loading screen's work, after the visitor presses Start: wait for the
 * heavy galleries (built when the page loaded) to finish loading, then walk
 * the camera through each of them for a few frames, unseen. Drawing a room
 * once is the only sure way to have every shader compiled, every texture on
 * the GPU and every shadow map made; a compile call alone skips anything
 * hidden, and those rooms are hidden from the lobby. Then the visitor is put
 * back at the lobby's entrance and the loading screen lifts.
 */
export function Prewarm() {
  const started = useMuseum((s) => s.started);
  useEffect(() => {
    if (!started || useMuseum.getState().prepared) return;
    let cancelled = false;
    (async () => {
      const progress = (p: number) => useMuseum.setState({ prepareProgress: p });
      ambience.setMuted(true);
      const home = playerRig.pose?.();
      await settled(700, 30000);
      progress(0.6);
      for (let i = 0; i < VIEWS.length && !cancelled; i++) {
        if (useMuseum.getState().prepared) return;
        playerRig.teleport?.(...VIEWS[i]);
        // A frame to move (and let the world switch), then a few drawn there.
        await frames(5);
        progress(0.6 + (0.35 * (i + 1)) / VIEWS.length);
      }
      // Anything the walk-through set loading (a bake, a model).
      await settled(400, 8000);
      if (cancelled || useMuseum.getState().prepared) return;
      if (home) playerRig.teleport?.(...home);
      // Back in the lobby, the last gallery visited (the garden) must be off screen before the
      // loading screen lifts, or it flashes up for a moment: wait for the world to switch back.
      const t0 = performance.now();
      await frames(2);
      while (useMuseum.getState().isolatedShown !== null && performance.now() - t0 < 3000) await frames(1);
      await frames(6);
      ambience.setMuted(useMuseum.getState().muted);
      useMuseum.setState({ prepared: true, prepareProgress: 1 });
    })();
    return () => {
      cancelled = true;
    };
  }, [started]);
  return null;
}
