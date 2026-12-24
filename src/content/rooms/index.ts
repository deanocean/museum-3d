import type { RoomDef } from '../types';
import { figurative } from './figurative';
import { garden } from './garden';
import { harbour } from './harbour';
import { lobby } from './lobby';
import { night } from './night';
import { sublime } from './sublime';
import { temple } from './temple';
import { theater } from './theater';
import { ukiyo } from './ukiyo';

/** Every built room. Add a new gallery here and place it in src/world/layout.ts. */
export const ROOMS: readonly RoomDef[] = [lobby, night, figurative, sublime, harbour, garden, ukiyo, theater, temple];

const byId = new Map(ROOMS.map((r) => [r.id, r]));

export function getRoom(id: string): RoomDef {
  const room = byId.get(id);
  if (!room) throw new Error(`Unknown room "${id}". Register it in src/content/rooms/index.ts.`);
  return room;
}
