import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { playerRig } from '../player/PlayerController';
import { useMuseum } from '../state/store';
import { PASSAGES } from '../world/layout';
import { WORLD } from '../world/world';
import { Atmosphere } from './Atmosphere';
import { Painting } from './Painting';
import { PaintingLights } from './PaintingLights';
import { OnDemandGallery } from './OnDemandGallery';
import { Passage } from './Passage';
import { RoomEnvironment } from './RoomEnvironment';
import { THEMES } from './themes';
import { Ferry } from './themes/harbour/Ferry';

/** Everything static in the world: rooms, passages and paintings, all driven by data. */
export function Museum() {
  return (
    <>
      {WORLD.rooms.map((room) => {
        const theme = THEMES[room.def.theme];
        const { Component, Standing } = theme;
        const gallery = (
          <>
            <Component room={room} />
            {/* Some themes hang their works themselves (the hall of forms shows them as windows). */}
            {!theme.drawsPaintings &&
              WORLD.paintings.filter((p) => p.roomId === room.def.id).map((p) => <Painting key={p.painting.id} placed={p} theme={theme} />)}
          </>
        );
        return (
          <RoomVisibility key={room.def.id} roomId={room.def.id}>
            <RoomEnvironment spec={theme.environment} bakeId={room.def.id} bakeGain={theme.bakeGain}>
              {Standing && <Standing room={room} />}
              {theme.onDemand ? <OnDemandGallery id={room.def.id}>{gallery}</OnDemandGallery> : gallery}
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
      {/* The boat between the harbour and the garden belongs to both. */}
      <Ferry />
      {/* The paintings one can walk into, each a world of its own far from the museum. */}
      <WorldTransition />
      <ThresholdTint />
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
    <group ref={group} visible={visible} userData={{ roomVisibility: true, alone: isolated && !SEEN_BACK.has(roomId) }}>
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
      useMuseum.setState({ veil: true, veilTint: paleVeil(target(s) ?? s.isolatedShown)?.base ?? null });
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

/** The look of a gallery's threshold veil when it is pale mist rather than the starry dark, else null. */
function paleVeil(roomId: string | null) {
  const room = roomId ? WORLD.rooms.find((r) => r.def.id === roomId) : undefined;
  const look = room ? THEMES[room.def.theme].veil : undefined;
  return look && !look.stars ? look : null;
}

/** The pale-veiled gallery whose passage the visitor stands in (world x, z), if any. */
function paleThresholdAt(x: number, z: number): string | null {
  for (const p of WORLD.passages) {
    if (!paleVeil(p.leadsTo.def.id)) continue;
    const dx = p.b[0] - p.a[0];
    const dz = p.b[1] - p.a[1];
    const len2 = dx * dx + dz * dz;
    const t = ((x - p.a[0]) * dx + (z - p.a[1]) * dz) / len2;
    const side = Math.abs((x - p.a[0]) * dz - (z - p.a[1]) * dx) / Math.sqrt(len2);
    if (t > -0.05 && t < 1.05 && side < p.width / 2 + 0.3) return p.leadsTo.def.id;
  }
  return null;
}

/**
 * Behind the last slice of a pale veil there is nothing yet: the gallery is
 * put on screen only once the visitor has stepped through its door. Paint
 * that nothing in the veil's own mist instead of the night-dark background,
 * so walking through the slices reads as one continuous haze.
 */
function ThresholdTint() {
  const scene = useThree((s) => s.scene);
  const dark = useMemo(() => (scene.background instanceof THREE.Color ? scene.background.clone() : new THREE.Color('#05070d')), [scene]);
  const tints = useMemo(() => new Map<string, THREE.Color>(), []);
  useFrame(() => {
    const bg = scene.background;
    if (!(bg instanceof THREE.Color)) return;
    const pose = playerRig.pose?.();
    const s = useMuseum.getState();
    let id = pose ? paleThresholdAt(pose[0], pose[1]) : null;
    // Through the door but the gallery not yet on screen (the fade is running).
    if (!id && s.insideRoom && s.currentRoomId && s.isolatedShown !== s.currentRoomId && paleVeil(s.currentRoomId)) id = s.currentRoomId;
    if (!id) return void bg.copy(dark);
    let c = tints.get(id);
    if (!c) tints.set(id, (c = new THREE.Color(paleVeil(id)!.base)));
    bg.copy(c);
  });
  return null;
}
