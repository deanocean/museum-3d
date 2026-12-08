import { regularPolygon } from '../../lib/geometry';
import type { RoomDef } from '../types';

/**
 * Gallery VI — the hall of forms (具象之間). The inside of a camera obscura:
 * no walls and no roof, only a black-and-white marble floor running out into
 * the dark, and five paintings hanging in it like windows of light. Each is
 * one hour of the same summer day in Delft, about 1660, from morning on the
 * left to evening on the right, and each throws its light across the floor.
 * The Milkmaid can be walked into (see src/content/worlds).
 *
 * A ten-sided plan, apothem 9 m. Walls: 0 N … 5 S (gate to the lobby), clockwise.
 * The windows hang on the far arc: 8 (WNW), 9, 0 (N, facing the gate), 1, 2 (ENE).
 */
export const figurative: RoomDef = {
  id: 'figurative',
  name: { zh: '第六室　具象之間', en: 'Gallery VI · Hall of Forms' },
  subtitle: { zh: '暗箱裡的一日', en: 'A Day in the Camera Obscura' },
  theme: 'figurative',
  polygon: regularPolygon(10, 9),
  wallHeight: 4.2,
  doorways: [{ wall: 5, offset: 0, width: 2.6, height: 3.8 }],
  intro:
    '光從小孔進來，世界便在牆上成形。這裡是一台暗箱，五扇畫是它的透鏡，全都望向 1660 年前後台夫特的同一個夏日：從清晨到黃昏。站到畫家站過的地方，再往前走，就會走進畫裡。',
  paintings: [
    // Shown far above true size, as windows: each fills the view from a few steps away.
    // centerHeight puts each horizon near eye level; The Milkmaid's exactly (its world depends on it).
    { paintingId: 'view-of-delft', wall: 8, offset: 0, scale: 2.9, centerHeight: 1.75 },
    { paintingId: 'little-street', wall: 9, offset: 0, scale: 4.95, centerHeight: 1.6 },
    { paintingId: 'milkmaid', wall: 0, offset: 0, scale: 2.4 / 0.41, centerHeight: 1.5668, featured: true },
    { paintingId: 'delft-courtyard', wall: 1, offset: 0, scale: 3.67, centerHeight: 1.6 },
    { paintingId: 'windmill-wijk', wall: 2, offset: 0, scale: 3.27, centerHeight: 1.62 },
  ],
  frame: 'blackLacquer',
};
