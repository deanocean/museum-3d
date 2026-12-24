import { useEffect } from 'react';
import { ambience } from '../audio/ambience';
import { toWorld } from '../lib/geometry';
import { frames, loadsDone, settled } from '../lib/loads';
import { playerRig } from '../player/PlayerController';
import { useMuseum } from '../state/store';
import { WORLD } from '../world/world';
import { THEMES } from './themes';

/** Every standpoint to draw once, world space (galleries made ready on demand are left for the walk to their door). */
const VIEWS: [number, number, number, number][] = WORLD.rooms.flatMap((room) =>
  ((!THEMES[room.def.theme].onDemand && THEMES[room.def.theme].warmViews) || []).map(([x, z, yaw, pitch]) => {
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
      // The bar follows the files as they come in (it never goes back when one file asks for more).
      const bar = setInterval(() => progress(Math.max(useMuseum.getState().prepareProgress, 0.6 * loadsDone())), 150);
      // Everything, however slow the line: let in early, the visitor would watch the rooms fill up. (The limit is for a file that never answers.)
      await settled(700, 120_000);
      clearInterval(bar);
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
