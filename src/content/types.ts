/**
 * Content model for the museum.
 *
 * Everything a curator would change (which paintings exist, which room they
 * hang in, what a room looks like) lives in plain data under src/content.
 * Rendering code reads these types and never hard-codes a painting or a room.
 */

/** A point on the floor plan, in metres: [x, z]. North is -z. */
export type Vec2 = readonly [number, number];

export interface Localized {
  zh: string;
  en: string;
}

/** Where scripts/fetch-paintings.mjs downloads the canonical image from. */
export type ImageSource = (
  | {
      kind: 'commons';
      file: string;
      /** Commons search words to fall back on if the file name ever changes. */
      search?: string;
    }
  | { kind: 'met'; objectId: number }
) & {
  /** Trim a dark photographic margin around the canvas when downloading. */
  trimBorder?: boolean;
  /** Keep only this part of the photograph when downloading: left, top, width, height as shares of the whole (a fresco cut from its wall). */
  crop?: readonly [number, number, number, number];
};

export interface Painting {
  id: string;
  title: Localized;
  artist: Localized;
  /** Display string, e.g. "1889" or "約 1825–30". */
  year: string;
  medium: string;
  /** Real size of the canvas, used to hang it at true scale. */
  sizeCm: { w: number; h: number };
  collection: Localized & { url?: string };
  /** CC0 = museum open access; PD-Art = faithful photo of a public-domain work. */
  license: 'CC0' | 'PD-Art';
  source: ImageSource;
  /** Two or three sentences for the info card. */
  description: string;
  /** Colours used for the placeholder until the real image is downloaded. */
  palette: readonly string[];
  /** How thick the paint stands, 0 (smooth glaze) to 1 (heavy impasto). Drives the surface relief. Default 0.25. */
  impasto?: number;
}

export interface Doorway {
  /** Index of the wall this opening is cut into. */
  wall: number;
  /** Metres from the wall's centre, positive toward the viewer's right when facing the wall from inside. */
  offset: number;
  width: number;
  height: number;
}

/** Closed doors on a wall that mark a gallery not built yet. Not walkable. */
export interface FutureDoor {
  wall: number;
  offset: number;
  label: Localized;
  width?: number;
  height?: number;
}

/** The museum's front doors: drawn closed, daylight in the transom. */
export interface Entrance {
  wall: number;
  offset: number;
  width: number;
  height: number;
}

export interface PaintingPlacement {
  paintingId: string;
  wall: number;
  offset: number;
  /** Height of the painting's centre above the floor. Defaults to eye level (1.55 m), raised for tall works so the frame clears the floor by 45 cm. */
  centerHeight?: number;
  /** Multiplier on real size; keep 1 unless a work is too small to read. */
  scale?: number;
  /** Frame for this work; defaults to the room's frame. */
  frame?: FrameStyle;
  /** Featured works get a brighter, tighter spotlight. */
  featured?: boolean;
  /**
   * Stands free on an easel instead of hanging (wall and offset are then
   * ignored): canvas centre at room-local `at`, `centerHeight` above the
   * floor, its face turned by `yaw` (as a wall's facingAngle), the top
   * leaning back by `tilt` radians. Drawn unframed, as a painter's canvas.
   */
  easel?: { at: Vec2; yaw: number; tilt: number };
  /**
   * Painted on the wall itself: the picture's own outline, metres from the
   * canvas centre (right, up). Drawn flush, cut to that shape, with no
   * canvas, frame or label.
   */
  fresco?: readonly Vec2[];
}

export type ThemeId = 'lobby' | 'night' | 'figurative' | 'sublime' | 'garden' | 'harbour' | 'ukiyo' | 'theater' | 'temple';

export interface RoomDef {
  id: string;
  name: Localized;
  subtitle: Localized;
  theme: ThemeId;
  /** Floor outline in local coordinates; walls run from vertex i to i+1, clockwise seen from above. */
  polygon: readonly Vec2[];
  wallHeight: number;
  doorways: readonly Doorway[];
  futureDoors?: readonly FutureDoor[];
  entrance?: Entrance;
  /** Two or three sentences shown on the wall of the passage leading in. */
  intro?: string;
  /** The work whose close view makes the night sky swirl (night theme). */
  swirlPaintingId?: string;
  paintings: readonly PaintingPlacement[];
  /**
   * Floor areas visitors cannot walk into (a pool, a plinth), local outlines.
   * The world adds their edges as walls; the room's theme decides how they look.
   */
  blocked?: readonly BlockedArea[];
  /** Set false for a room that is only the way into another: the lobby's floor plan leaves it out. */
  onPlan?: boolean;
  /** Picture-frame style for every painting in the room. */
  frame: FrameStyle;
  /**
   * The passage leading in is a corridor of its own size (narrower and lower
   * than the doorways at its ends), ending at this room's doorway; the theme
   * draws it. The doorways may then differ in size.
   */
  approach?: { width: number; height: number };
  /**
   * Floor areas outside the room's own walls that still belong to it (a
   * courtyard behind a picture frame): walkable, counted as inside the room.
   */
  annexes?: readonly Annex[];
  /**
   * Walkable ground that is not at floor level, local coordinates: the
   * first area that holds a point sets its height (a flat `y`, or with
   * `ramp` a slope from `y` at `from` to `y1` at `to`, for a stair).
   * Everywhere else the ground is the floor, 0.
   */
  levels?: readonly GroundLevel[];
}

export interface GroundLevel {
  outline: readonly Vec2[];
  y: number;
  ramp?: { from: Vec2; to: Vec2; y1: number };
}

export interface Annex {
  /** Where the annex opens off one of the room's walls; that stretch of wall is left open. */
  opening: { wall: number; offset: number; width: number };
  /**
   * Its edge as an open line, local coordinates, from one end of the opening
   * round the annex to the other; every segment is a wall.
   */
  outline: readonly Vec2[];
}

export interface BlockedArea {
  /** What stands here; the theme draws it. */
  kind: 'pool' | 'bench' | 'pedestal' | 'column' | 'wall' | 'furniture';
  /** Outline in the room's local coordinates. */
  outline: readonly Vec2[];
  /** Low enough to see over (water's edge, a step): the close view may stand the camera beyond it. */
  low?: boolean;
}

export type FrameStyle = 'gilded' | 'antiqueGilt' | 'darkWood' | 'blackLacquer';
