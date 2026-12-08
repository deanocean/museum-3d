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
          <RoomEnvironment key={room.def.id} spec={theme.environment} bakeId={room.def.id} bakeGain={theme.bakeGain}>
            <Component room={room} />
            {WORLD.paintings
              .filter((p) => p.roomId === room.def.id)
              .map((p) => (
                <Painting key={p.painting.id} placed={p} theme={theme} />
              ))}
          </RoomEnvironment>
        );
      })}
      {WORLD.passages.map((p, i) => {
        // A passage takes the look of the gallery it leads into (the room that is not the lobby).
        const theme = THEMES[p.leadsTo.def.theme];
        return (
          <RoomEnvironment key={i} spec={theme.environment} bakeId={p.leadsTo.def.id} bakeGain={theme.bakeGain}>
            <Passage passage={p} />
          </RoomEnvironment>
        );
      })}
      <PaintingLights />
      <Atmosphere />
    </>
  );
}
