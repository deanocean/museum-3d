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
  // The pool sits toward the south, leaving a deep landing before The Starry Night.
  blocked: [
    { kind: 'pool', outline: offsetRect(rectangle(13 - 2 * 2.6, 3.6), 0, 0.6) },
    // Bench facing The Starry Night, 3.2 m from the north wall.
    { kind: 'bench', outline: offsetRect(rectangle(1.8, 0.5), 0, -5 + 3.2) },
  ],
  intro:
    '夜晚讓畫家看見白天看不見的顏色。梵谷在星空下架起畫架，惠斯勒把煙火化成一片金色的霧，弗里德里希讓兩個人安靜地望著月亮。請放慢腳步，讓眼睛適應黑暗。',
  swirlPaintingId: 'starry-night',
  paintings: [
    { paintingId: 'starry-night', wall: 0, offset: 0, featured: true },
    { paintingId: 'cafe-terrace', wall: 1, offset: -1.9, frame: 'gilded' },
    { paintingId: 'falling-rocket', wall: 1, offset: 2.1, frame: 'blackLacquer' },
    { paintingId: 'starry-night-rhone', wall: 3, offset: 1.9, frame: 'gilded' },
    { paintingId: 'two-men-moon', wall: 3, offset: -2.1, frame: 'gilded' },
  ],
  frame: 'darkWood',
};
