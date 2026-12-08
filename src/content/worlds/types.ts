import type { Vec2 } from '../types';

/**
 * A painting you can walk into (Gallery VI, the hall of forms).
 *
 * The world is built in the painter's own frame, in metres: the painter's eye
 * is at (0, eyeHeight, 0) looking along −z, x to the right, y up from the
 * painted floor. Seen from that eye every surface is drawn with the painting
 * projected onto it, so the view from there is the painting exactly; step
 * away and the parts the painter never saw are drawn as underdrawing on
 * bare canvas ("what was not painted has not been painted yet").
 */
export interface PaintingWorldDef {
  id: string;
  /** The work in src/content/paintings.ts whose window leads here. */
  paintingId: string;
  /** The painter's camera, recovered from the painting's perspective. */
  camera: {
    /** Size of the room image (public/paintings/<id>.jpg) the numbers below are measured on. */
    imagePx: Vec2;
    /** The vanishing point of lines running straight into the picture: the principal point. */
    principalPx: Vec2;
    /** Focal length, pixels: distance from the eye to the picture plane in image pixels. */
    focalPx: number;
    /** Height of the painter's eye above the painted floor, metres. */
    eyeHeight: number;
  };
  /** Layers cut from the painting by scripts/worlds (public/worlds/<id>/). */
  layers: {
    /** The figures on transparency. */
    figure: string;
    /** The painting with the figures painted out, for the surfaces behind them. */
    plate: string;
  };
  /** Solid surfaces, in the painter's frame. */
  shapes: readonly WorldShape[];
  /** Figures stand as relief cards facing the painter. */
  figures: readonly FigureCard[];
  /** The floor the visitor may walk, as an outline in x/z; its edges are walls. */
  walkable: readonly Vec2[];
  /** A thin stream to animate (the milk), from top to bottom, painter's frame. */
  stream?: { from: [number, number, number]; to: [number, number, number]; width: number; color: string };
}

/**
 * Which image a surface takes: `paint` the painting itself, `plate` the
 * painting with the figures removed (walls and floor behind them).
 */
export type Skin = 'paint' | 'plate';

export type WorldShape = (
  | {
      kind: 'box';
      /** Centre of the box. */
      center: [number, number, number];
      size: [number, number, number];
      /** Turn about the vertical, radians: positive swings the box's far (−z) side toward +x. */
      yaw?: number;
      skin: Skin;
    }
  | {
      kind: 'cylinder';
      /** Centre of the base. */
      base: [number, number, number];
      radius: number;
      height: number;
      skin: Skin;
    }
  | {
      /** An inside-facing room box: floor, ceiling and four walls seen from within. */
      kind: 'room';
      min: [number, number, number];
      max: [number, number, number];
      skin: Skin;
    }
) & {
  /**
   * false: the shape is left out of the painter's depth map, so it hides
   * nothing behind it. For small things low in a low view, whose shadow in
   * the depth map would otherwise blank out a whole table top or floor.
   */
  occludes?: boolean;
};

export interface FigureCard {
  /** Distance from the painter's eye to the card, metres. */
  depth: number;
  /** How far the middle of the figure stands out from the card, metres (soft relief). */
  relief: number;
}
