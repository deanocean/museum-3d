import { useEffect, type RefObject } from 'react';
import type * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { applyBake, hasBake, liveWithDimAreaLights, restoreBaked } from './bakedLighting';

/**
 * Applies a group's full bake (BakeSettings.mode 'full') to the meshes under it,
 * again as late models arrive: each finds its own baked copy by its shape.
 */
export function useGroupBake(group: RefObject<THREE.Group | null>, id: string, gain: number) {
  // A component that renders anew may hand its meshes their plain geometry back: restore the baked one before each draw.
  useFrame(restoreBaked);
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
    // Sent once an on-demand gallery's files are in (scene/OnDemandGallery), so it is lit before anyone sees it.
    window.addEventListener('museum:gallery-loaded', apply);
    const timers = [0, 2000, 6000, 12000, 20000, 30000].map((t) => setTimeout(apply, t));
    return () => {
      window.removeEventListener('museum:gallery-loaded', apply);
      timers.forEach(clearTimeout);
    };
  }, [group, id, gain]);
}
