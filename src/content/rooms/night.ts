import { regularPolygon } from '../../lib/geometry';
import type { RoomDef } from '../types';

/**
 * Gallery I — the night hall. No walls, no roof: an octagonal floor of still,
 * black water in an open night that reaches down to the horizon on every side.
 * Each painting stands on its own dark stele at the rim of the octagon; the
 * walls exist only as an invisible edge (and as the one gate the passage
 * opens through).
 * Walls: 0 N (The Starry Night), 1 NE, 2 E, 3 SE, 4 S (gate to the lobby), 5 SW, 6 W, 7 NW.
 */
export const night: RoomDef = {
  id: 'night',
  name: { zh: '第一室　夜之廳', en: 'Gallery I · Hall of Night' },
  subtitle: { zh: '星空與夢境', en: 'Stars and Dreams' },
  theme: 'night',
  polygon: regularPolygon(8, 6),
  wallHeight: 4.5,
  doorways: [{ wall: 4, offset: 0, width: 2.6, height: 3.8 }],
  intro:
    '夜晚讓畫家看見白天看不見的顏色。梵谷在星空下架起畫架，惠斯勒把煙火化成一片金色的霧，弗里德里希讓兩個人安靜地望著月亮。走進去，星空會在四面八方。',
  swirlPaintingId: 'starry-night',
  paintings: [
    // Shown well above true size: in open night they float far off with nothing to measure them by.
    { paintingId: 'starry-night', wall: 0, offset: 0, featured: true, scale: 3.4, centerHeight: 2.3 },
    { paintingId: 'cafe-terrace', wall: 1, offset: 0, scale: 2.2, centerHeight: 1.75 },
    { paintingId: 'falling-rocket', wall: 2, offset: 0, scale: 2.5, centerHeight: 1.65 },
    { paintingId: 'two-men-moon', wall: 6, offset: 0, scale: 3.0, centerHeight: 1.65 },
    { paintingId: 'starry-night-rhone', wall: 7, offset: 0, scale: 2.1, centerHeight: 1.65 },
  ],
  frame: 'gilded',
};
