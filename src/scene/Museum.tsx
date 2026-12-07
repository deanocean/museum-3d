import { WORLD } from '../world/world';
import { Painting } from './Painting';
import { Passage } from './Passage';
import { THEMES } from './themes';

/** Everything static in the world: rooms, passages and paintings, all driven by data. */
export function Museum() {
  return (
    <>
      {WORLD.rooms.map((room) => {
        const { Component } = THEMES[room.def.theme];
        return <Component key={room.def.id} room={room} />;
      })}
      {WORLD.passages.map((p, i) => (
        <Passage key={i} passage={p} />
      ))}
      {WORLD.paintings.map((p) => {
        const room = WORLD.rooms.find((r) => r.def.id === p.roomId)!;
        return <Painting key={p.painting.id} placed={p} spot={THEMES[room.def.theme].spot} />;
      })}
    </>
  );
}
