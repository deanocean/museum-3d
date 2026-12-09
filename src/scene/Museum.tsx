import { useEffect, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../state/store';
import { PASSAGES } from '../world/layout';
import { WORLD } from '../world/world';
import { Atmosphere } from './Atmosphere';
import { Painting } from './Painting';
import { PaintingLights } from './PaintingLights';
import { Passage } from './Passage';
import { RoomEnvironment } from './RoomEnvironment';
import { THEMES } from './themes';

/** Everything static in the world: rooms, passages and paintings, all driven by data. */
export function Museum() {
  return (
    <>
      {WORLD.rooms.map((room) => {
        const theme = THEMES[room.def.theme];
        const { Component } = theme;
        return (
          <RoomVisibility key={room.def.id} roomId={room.def.id}>
            <RoomEnvironment spec={theme.environment} bakeId={room.def.id} bakeGain={theme.bakeGain}>
              <Component room={room} />
              {/* Some themes hang their works themselves (the hall of forms shows them as windows). */}
              {!theme.drawsPaintings &&
                WORLD.paintings
                .filter((p) => p.roomId === room.def.id)
                .map((p) => (
                  <Painting key={p.painting.id} placed={p} theme={theme} />
                ))}
            </RoomEnvironment>
          </RoomVisibility>
        );
      })}
      {WORLD.passages.map((p, i) => {
        // A passage takes the look of the gallery it leads into (the room that is not the lobby).
        const theme = THEMES[p.leadsTo.def.theme];
        return (
          <RoomVisibility key={i} roomId={null} alsoWith={theme.Passage ? p.leadsTo.def.id : undefined} joins={[PASSAGES[i].from.roomId, PASSAGES[i].to.roomId]}>
            <RoomEnvironment spec={theme.environment} bakeId={p.leadsTo.def.id} bakeGain={theme.bakeGain}>
              <Passage passage={p} />
            </RoomEnvironment>
          </RoomVisibility>
        );
      })}
      {/* The paintings one can walk into, each a world of its own far from the museum. */}
      <WorldTransition />
      <PaintingLights />
      <Atmosphere />
    </>
  );
}

/**
 * Hides a room (or, with roomId null, a passage) while the visitor stands
 * inside an isolated room (see ThemeEntry.isolated). Once they step into a
 * passage everything shows again, so the way back is there.
 */
function RoomVisibility({ roomId, alsoWith, joins, children }: { roomId: string | null; alsoWith?: string; joins?: [string, string]; children: ReactNode }) {
  // An isolated room shows only while the visitor is in it; from outside, a veil stands in for it.
  const isolated = roomId !== null && !!THEMES[WORLD.rooms.find((r) => r.def.id === roomId)!.def.theme].isolated;
  // A passage drawn by its gallery's theme (an approach corridor) stays on screen with that gallery.
  const visible = useMuseum((s) =>
    isolated
      ? s.isolatedShown === roomId
      : s.isolatedShown === null ||
        s.isolatedShown === roomId ||
        (!!alsoWith && s.isolatedShown === alsoWith) ||
        // Seen back through an open door: that room, and the passages leading on from it, as they look from inside it.
        (roomId !== null && !!SEEN_BACK.get(s.isolatedShown)?.has(roomId)) ||
        (!!joins && joins.some((j) => SEEN_BACK.get(s.isolatedShown!)?.has(j))),
  );
  // Out of doors in that room, what is only there to be seen back through the door would rise over the rooftops.
  // Hide its meshes alone: its lights stay, so the light count (and with it every shader) does not change.
  const seenBackOnly = useMuseum(
    (s) =>
      !isolated &&
      s.isolatedShown !== null &&
      s.isolatedShown !== roomId &&
      !(alsoWith && s.isolatedShown === alsoWith) &&
      ((roomId !== null && !!SEEN_BACK.get(s.isolatedShown)?.has(roomId)) || (!!joins && joins.some((j) => SEEN_BACK.get(s.isolatedShown!)?.has(j)))),
  );
  const outdoors = useMuseum((s) => s.outdoors);
  const group = useRef<THREE.Group>(null);
  useEffect(() => {
    const g = group.current;
    if (!g || !(seenBackOnly && outdoors)) return;
    const hidden: THREE.Object3D[] = [];
    g.traverse((o) => {
      if (o.visible && ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite)) {
        o.visible = false;
        hidden.push(o);
      }
    });
    return () => hidden.forEach((o) => (o.visible = true));
  }, [seenBackOnly, outdoors]);
  return (
    <group ref={group} visible={visible}>
      {children}
    </group>
  );
}

/** For each isolated room that looks back through its door (ThemeEntry.seesBack), the rooms its passages join it to. */
const SEEN_BACK = new Map<string, Set<string>>(
  WORLD.rooms
    .filter((r) => THEMES[r.def.theme].isolated && THEMES[r.def.theme].seesBack)
    .map((r) => [
      r.def.id,
      new Set(PASSAGES.flatMap((l) => (l.to.roomId === r.def.id ? [l.from.roomId] : l.from.roomId === r.def.id ? [l.to.roomId] : []))),
    ]),
);

/** How long the fade to dark takes before the world changes behind it, and the fade back, ms. */
const VEIL_IN = 380;
const VEIL_OUT = 700;

/**
 * Swaps which rooms are on screen when the visitor enters or leaves an
 * isolated room, behind a short fade to dark so the world never pops.
 */
function WorldTransition() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const target = (s: ReturnType<typeof useMuseum.getState>) => {
      const current = WORLD.rooms.find((r) => r.def.id === s.currentRoomId);
      if (current && s.insideRoom && THEMES[current.def.theme].isolated) return current.def.id;
      // Before a gallery's closed front door, its world is already there behind it.
      return s.atDoorOf;
    };
    const check = () => {
      const s = useMuseum.getState();
      if (timer || target(s) === s.isolatedShown) return;
      // First start: no fade, just show the right world. Leaving an isolated room
      // needs none either: the visitor steps into the dark slices of the passage
      // veil and walks out of them toward the light.
      // Nor does arriving at a gallery's own door: the closed door hides the change.
      if (!s.started || target(s) === null || target(s) === s.atDoorOf) return useMuseum.setState({ isolatedShown: target(s) });
      // Set the timer before the store changes: the change runs check() again at once.
      timer = setTimeout(() => {
        useMuseum.setState({ isolatedShown: target(useMuseum.getState()) });
        timer = setTimeout(() => {
          useMuseum.setState({ veil: false });
          timer = setTimeout(() => {
            timer = null;
            check();
          }, VEIL_OUT);
        }, 60);
      }, VEIL_IN);
      useMuseum.setState({ veil: true });
    };
    check();
    const unsubscribe = useMuseum.subscribe(check);
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, []);
  return null;
}
