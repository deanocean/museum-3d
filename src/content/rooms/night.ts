import { offsetRect, rectangle } from '../../lib/geometry';
import type { RoomDef } from '../types';

/**
 * Gallery I — the night hall. 13 m × 10 m under a starry dome, floor of still water.
 * Walls: 0 N (The Starry Night), 1 E, 2 S (door to the lobby), 3 W.
 */
export const night: RoomDef = {
  id: 'night',
  name: { zh: '第一室　夜之廳', en: 'Gallery I · Hall of Night' },
  subtitle: { zh: '星空與夢境', en: 'Stars and Dreams' },
  theme: 'night',
  polygon: rectangle(13, 10),
  wallHeight: 4.5,
  doorways: [{ wall: 2, offset: 0, width: 2.6, height: 3.8 }],
  // A still pool fills the middle; visitors walk the stone path around it.
  blocked: [
    { kind: 'pool', outline: rectangle(13 - 2 * 2.6, 10 - 2 * 2.6) },
    // Bench facing The Starry Night, 1.9 m from the north wall.
    { kind: 'bench', outline: offsetRect(rectangle(1.9, 0.48), 0, -5 + 1.9) },
  ],
  paintings: [
    { paintingId: 'starry-night', wall: 0, offset: 0, featured: true },
    { paintingId: 'cafe-terrace', wall: 1, offset: -2.2 },
    { paintingId: 'falling-rocket', wall: 1, offset: 2.2 },
    { paintingId: 'starry-night-rhone', wall: 3, offset: 2.2 },
    { paintingId: 'two-men-moon', wall: 3, offset: -2.2 },
  ],
  frame: 'darkWood',
};
