import { circle, regularPolygon } from '../../lib/geometry';
import type { RoomDef } from '../types';

/**
 * Rotunda lobby: an octagon, 16 m across, 7 m tall, lit by a skylight.
 * Walls: 0 N (night hall), 1 NE (sanctuary), 2 E (floating world), 3 SE (hall of forms), 4 S (entrance), 5 SW (the sublime), 6 W (garden of light), 7 NW (theatre of light).
 */
const OUTLINE = regularPolygon(8, 8);

export const lobby: RoomDef = {
  id: 'lobby',
  name: { zh: '入口大廳', en: 'Rotunda' },
  subtitle: { zh: '時光迴廊', en: 'Hall of Time' },
  theme: 'lobby',
  polygon: OUTLINE,
  wallHeight: 7,
  doorways: [
    { wall: 0, offset: 0, width: 2.6, height: 3.8 },
    { wall: 3, offset: 0, width: 2.6, height: 3.8 },
    { wall: 5, offset: 0, width: 2.6, height: 3.8 },
    { wall: 6, offset: 0, width: 2.6, height: 3.8 },
    { wall: 2, offset: 0, width: 2.6, height: 3.8 },
    { wall: 7, offset: 0, width: 2.6, height: 3.8 },
    { wall: 1, offset: 0, width: 2.6, height: 3.8 },
  ],
  entrance: { wall: 4, offset: 0, width: 3.2, height: 4.0 },
  paintings: [],
  blocked: [
    // Lectern with the museum plan, at the centre.
    { kind: 'pedestal', outline: circle(0, 0, 0.75, 16) },
    // The brass posts and rope before the front doors.
    {
      kind: 'furniture',
      outline: [
        [-2.1, 7.1],
        [-2.1, 7.4],
        [2.1, 7.4],
        [2.1, 7.1],
      ],
    },
    // Pilasters in every corner.
    ...OUTLINE.map(([x, z]) => ({ kind: 'column' as const, outline: circle(x, z, 0.45, 10) })),
  ],
  frame: 'gilded',
};
