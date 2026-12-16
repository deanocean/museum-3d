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
/**
 * The first slots also cast shadows, so works lit from them show the thin
 * shadow a frame throws on the wall below it (the first works to need a light
 * get them; lights never swap between works still in view). Their shadow maps are drawn
 * only when a light moves, since nothing in a gallery does.
 */
const SHADOW_SLOTS = 3;
const FADE_PER_SECOND = 3;

export interface PaintingSpot {
  /** The painting's id. */
  id: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  angle: number;
  penumbra: number;
  /** Wants a shadow-casting slot. */
  shadow: boolean;
}

/**
 * Live dimmers, by painting id (1 when absent): a theme raises and lowers its works' own lights with
 * these (the theatre's lighting cues), with no change to which light serves which work.
 */
export const spotGain = new Map<string, number>();
/** Level of each framing light on its canvas (spot.custom[id].canvas), 0..1 and more; set by the theme. */
export const canvasLevel = new Map<string, number>();

/** Where a painting's light hangs and how wide its cone is, from its room's theme. */
export function spotFor(p: PlacedPainting): PaintingSpot {
  const room = WORLD.rooms.find((r) => r.def.id === p.roomId)!;
  const theme = THEMES[room.def.theme];
  const s = theme.spot;
  const normal = new THREE.Vector3(p.normal[0], 0, p.normal[1]);
  const target = new THREE.Vector3(...p.position).addScaledVector(normal, 0.05);
  const reach = (Math.max(p.widthM, p.heightM) / 2 + 0.12) * 1.45;
  const own = s.custom?.[p.painting.id];
  if (own) {
    // The visitor faces the wall: their right is the normal turned a quarter clockwise seen from above.
    const right = new THREE.Vector3(normal.z, 0, -normal.x);
    const centre = new THREE.Vector3(...p.position);
    const at = (o: [number, number, number]) => centre.clone().addScaledVector(right, o[0]).add(new THREE.Vector3(0, o[1], 0)).addScaledVector(normal, o[2]);
    const position = at(own.from);
    const aim = own.at ? at(own.at) : target;
    return {
      id: p.painting.id,
      position,
      target: aim,
      color: new THREE.Color(own.color ?? s.color),
      intensity: own.intensity,
      angle: own.angle ?? Math.atan(reach / position.distanceTo(aim)),
      penumbra: own.penumbra ?? 0.65,
      shadow: !!own.shadow,
    };
  }
  const position = new THREE.Vector3(p.position[0], s.aboveCenter !== undefined ? p.position[1] + s.aboveCenter : room.def.wallHeight - s.belowCeiling, p.position[2]).addScaledVector(normal, s.distance);
  // The pool of light is about 1.45× the framed work.
  const angle = Math.atan(reach / position.distanceTo(target));
  return { id: p.painting.id, position, target, color: new THREE.Color(s.color), intensity: s.intensity * (p.featured ? 1.5 : 1), angle, penumbra: 0.65, shadow: false };
}

interface Slot {
  light: THREE.SpotLight;
  assigned: number | null;
  wanted: number | null;
  level: number;
}

/** Keeps slots already on a wanted painting, and hands the free ones the rest. */
function assign(slots: Slot[], wanted: number[], wantsShadow: (i: number) => boolean) {
  const keep = new Set(wanted);
  for (const s of slots) s.wanted = s.assigned !== null && keep.has(s.assigned) ? s.assigned : null;
  const covered = new Set(slots.map((s) => s.wanted));
  const free = slots.filter((s) => s.wanted === null);
  // Works that ask for a shadow take the free shadow-casting slots (the first ones) before the rest.
  const order = [...wanted.filter(wantsShadow), ...wanted.filter((i) => !wantsShadow(i))];
  for (const i of order) {
    if (covered.has(i)) continue;
    const slot = free.shift();
    if (slot) slot.wanted = i;
  }
}

export function PaintingLights() {
  const spots = useMemo(() => WORLD.paintings.map(spotFor), []);
  const slots = useRef<Slot[]>([]);
  const group = useRef<THREE.Group>(null);

  useLayoutEffect(() => {
    const g = group.current!;
    slots.current = Array.from({ length: POOL_SIZE }, (_, i) => {
      const light = new THREE.SpotLight('#ffffff', 0, 0, 0.5, 0.65, 2);
      if (i < SHADOW_SLOTS) {
        light.castShadow = true;
        light.shadow.mapSize.set(1024, 1024);
        light.shadow.bias = -0.0004;
        light.shadow.normalBias = 0.01;
        light.shadow.camera.near = 0.3;
        light.shadow.camera.far = 6;
        light.shadow.autoUpdate = false;
        light.shadow.needsUpdate = true;
      }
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
      // A lit work keeps its light for as long as it stays in the ranking: moving it
      // to another slot (say, a shadow-casting one) would fade it out and back in,
      // which a visitor sees as the painting blinking. Newly ranked works take free
      // slots, shadow-casting ones first.
      assign(slots.current, ranked, (i) => spots[i].shadow);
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
            slot.light.penumbra = s.penumbra;
            if (slot.light.castShadow) {
              // Room for lights hung further off than the standard 2–3 m.
              slot.light.shadow.camera.far = Math.max(6, s.position.distanceTo(s.target) + 3);
              slot.light.shadow.camera.updateProjectionMatrix();
              slot.light.shadow.needsUpdate = true;
            }
          }
        }
      } else if (slot.assigned !== null) {
        slot.level = Math.min(1, slot.level + step);
      }
      slot.light.intensity = slot.assigned === null ? 0 : spots[slot.assigned].intensity * slot.level * (spotGain.get(spots[slot.assigned].id) ?? 1);
    }
  });

  return <group ref={group} />;
}
