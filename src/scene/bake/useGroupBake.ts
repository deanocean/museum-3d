import { useEffect, type RefObject } from 'react';
import type * as THREE from 'three';
import { applyBake, hasBake, liveWithDimAreaLights } from './bakedLighting';

/**
 * Applies a group's full bake (BakeSettings.mode 'full') to the meshes under it,
 * again as late models arrive: each finds its own baked copy by its shape.
 */
export function useGroupBake(group: RefObject<THREE.Group | null>, id: string, gain: number) {
  useEffect(() => {
    if (!hasBake(id)) return;
    let total = 0;
    const apply = () => {
      const g = group.current;
      if (!g) return;
      applyBake(id, g, 0.3, gain, true).then((n) => {
        if (n) console.info(`[bake] ${id}: ${(total += n)} meshes`);
        liveWithDimAreaLights(g);
      });
    };
    const timers = [0, 2000, 6000, 12000, 20000, 30000].map((t) => setTimeout(apply, t));
    return () => timers.forEach(clearTimeout);
  }, [group, id, gain]);
}
