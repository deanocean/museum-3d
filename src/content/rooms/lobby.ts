import { regularPolygon } from '../../lib/geometry';
import type { RoomDef } from '../types';

/**
 * Rotunda lobby: an octagon, 16 m across, 7 m tall, lit by a skylight.
 * Walls: 0 N, 1 NE, 2 E, 3 SE, 4 S (entrance), 5 SW, 6 W, 7 NW.
 */
export const lobby: RoomDef = {
  id: 'lobby',
  name: { zh: '入口大廳', en: 'Rotunda' },
  subtitle: { zh: '時光迴廊', en: 'Hall of Time' },
  theme: 'lobby',
  polygon: regularPolygon(8, 8),
  wallHeight: 7,
  doorways: [{ wall: 0, offset: 0, width: 2.6, height: 3.8 }],
  futureDoors: [
    { wall: 1, offset: 0, label: { zh: '第四室　神話聖殿・籌備中', en: 'Gallery IV · coming soon' } },
    { wall: 2, offset: 0, label: { zh: '第二室　浮世之海・籌備中', en: 'Gallery II · coming soon' } },
    { wall: 6, offset: 0, label: { zh: '第三室　光之花園・籌備中', en: 'Gallery III · coming soon' } },
    { wall: 7, offset: 0, label: { zh: '第五室　光影劇場・籌備中', en: 'Gallery V · coming soon' } },
  ],
  paintings: [],
  frame: 'gilded',
};
