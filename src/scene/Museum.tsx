import type { ReactNode } from 'react';
import { useMuseum } from '../state/store';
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
              {WORLD.paintings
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
          <RoomVisibility key={i} roomId={null}>
            <RoomEnvironment spec={theme.environment} bakeId={p.leadsTo.def.id} bakeGain={theme.bakeGain}>
              <Passage passage={p} />
            </RoomEnvironment>
          </RoomVisibility>
        );
      })}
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
function RoomVisibility({ roomId, children }: { roomId: string | null; children: ReactNode }) {
  const visible = useMuseum((s) => {
    const current = WORLD.rooms.find((r) => r.def.id === s.currentRoomId);
    return !current || !s.insideRoom || current.def.id === roomId || !THEMES[current.def.theme].isolated;
  });
  return <group visible={visible}>{children}</group>;
}
