import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../state/store';
import { WORLD, type PlacedPainting } from '../world/world';
import { THEMES } from './themes';

/**
 * A fixed pool of spotlights, handed to the paintings nearest the visitor.
 *
 * Every light in a three.js scene is evaluated for every lit pixel, and
 * changing the number of lights recompiles every shader. So rather than one
 * light per painting, the museum keeps POOL_SIZE lights alive and moves them:
 * a light fades out, jumps to its new painting, and fades back in.
 */
const POOL_SIZE = 8;
const FADE_PER_SECOND = 3;

export interface PaintingSpot {
  position: THREE.Vector3;
  target: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  angle: number;
}

/** Where a painting's light hangs and how wide its cone is, from its room's theme. */
export function spotFor(p: PlacedPainting): PaintingSpot {
  const room = WORLD.rooms.find((r) => r.def.id === p.roomId)!;
  const theme = THEMES[room.def.theme];
  const s = theme.spot;
  const normal = new THREE.Vector3(p.normal[0], 0, p.normal[1]);
  const target = new THREE.Vector3(...p.position).addScaledVector(normal, 0.05);
  const position = new THREE.Vector3(p.position[0], room.def.wallHeight - s.belowCeiling, p.position[2]).addScaledVector(normal, s.distance);
  // The pool of light is about 1.45× the framed work.
  const reach = (Math.max(p.widthM, p.heightM) / 2 + 0.12) * 1.45;
  const angle = Math.atan(reach / position.distanceTo(target));
  return { position, target, color: new THREE.Color(s.color), intensity: s.intensity * (p.featured ? 1.5 : 1), angle };
}

interface Slot {
  light: THREE.SpotLight;
  assigned: number | null;
  wanted: number | null;
  level: number;
}

export function PaintingLights() {
  const spots = useMemo(() => WORLD.paintings.map(spotFor), []);
  const slots = useRef<Slot[]>([]);
  const group = useRef<THREE.Group>(null);

  useLayoutEffect(() => {
    const g = group.current!;
    slots.current = Array.from({ length: POOL_SIZE }, () => {
      const light = new THREE.SpotLight('#ffffff', 0, 0, 0.5, 0.65, 2);
      g.add(light, light.target);
      return { light, assigned: null, wanted: null, level: 0 };
    });
    return () => {
      for (const s of slots.current) {
        g.remove(s.light, s.light.target);
        s.light.dispose();
      }
    };
  }, []);

  const lastPick = useRef(new THREE.Vector3(Infinity, 0, 0));
  const lastRoom = useRef<string | null>(null);
  useFrame(({ camera }, delta) => {
    // Re-rank only after the visitor has moved a little, or crossed into another room.
    const roomId = useMuseum.getState().currentRoomId;
    if (camera.position.distanceToSquared(lastPick.current) > 0.25 || roomId !== lastRoom.current) {
      lastPick.current.copy(camera.position);
      lastRoom.current = roomId;
      // The room the visitor stands in comes first, so works behind a wall never take its lights.
      const ranked = spots
        .map((s, i) => ({ i, d: s.target.distanceToSquared(camera.position) + (WORLD.paintings[i].roomId === roomId ? 0 : 1e4) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, POOL_SIZE)
        .map((r) => r.i);
      const keep = new Set(ranked);
      // Slots already on a wanted painting stay; the rest are freed for new ones.
      for (const s of slots.current) s.wanted = s.assigned !== null && keep.has(s.assigned) ? s.assigned : null;
      const covered = new Set(slots.current.map((s) => s.wanted));
      const free = slots.current.filter((s) => s.wanted === null);
      for (const i of ranked) {
        if (covered.has(i)) continue;
        const slot = free.shift();
        if (slot) slot.wanted = i;
      }
    }

    for (const slot of slots.current) {
      const step = delta * FADE_PER_SECOND;
      if (slot.wanted !== slot.assigned) {
        slot.level = Math.max(0, slot.level - step);
        if (slot.level === 0) {
          slot.assigned = slot.wanted;
          if (slot.assigned !== null) {
            const s = spots[slot.assigned];
            slot.light.position.copy(s.position);
            slot.light.target.position.copy(s.target);
            slot.light.color.copy(s.color);
            slot.light.angle = s.angle;
          }
        }
      } else if (slot.assigned !== null) {
        slot.level = Math.min(1, slot.level + step);
      }
      slot.light.intensity = slot.assigned === null ? 0 : spots[slot.assigned].intensity * slot.level;
    }
  });

  return <group ref={group} />;
}
