import { circle, regularPolygon } from '../../lib/geometry';
import type { RoomDef } from '../types';

/**
 * Rotunda lobby: an octagon, 16 m across, 7 m tall, lit by a skylight.
 * Walls: 0 N (night hall), 1 NE, 2 E, 3 SE (hall of forms), 4 S (entrance), 5 SW (romanticism, to come), 6 W, 7 NW.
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
  ],
  futureDoors: [
    { wall: 1, offset: 0, label: { zh: '第四室　神話聖殿', en: 'Gallery IV' } },
    { wall: 2, offset: 0, label: { zh: '第二室　浮世之海', en: 'Gallery II' } },
    { wall: 6, offset: 0, label: { zh: '第三室　光之花園', en: 'Gallery III' } },
    { wall: 7, offset: 0, label: { zh: '第五室　光影劇場', en: 'Gallery V' } },
    { wall: 5, offset: 0, label: { zh: '第七室　浪漫之境', en: 'Gallery VII' } },
  ],
  entrance: { wall: 4, offset: 0, width: 3.2, height: 4.0 },
  paintings: [],
  blocked: [
    // Lectern with the museum plan, at the centre.
    { kind: 'pedestal', outline: circle(0, 0, 0.75, 16) },
    // Pilasters in every corner.
    ...OUTLINE.map(([x, z]) => ({ kind: 'column' as const, outline: circle(x, z, 0.45, 10) })),
  ],
  frame: 'gilded',
};
