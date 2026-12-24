import type { ComponentType } from 'react';
import type { ThemeId } from '../../content/types';
import type { AmbienceBed, FootstepSurface } from '../../audio/ambience';
import type { EnvironmentSpec } from '../RoomEnvironment';
import type { Passage as PassageData } from '../../world/world';
import type { VeilLook } from '../ThresholdVeil';
import { DelftHouse, HouseLights } from './delft/DelftHouse';
import { DelftGang } from './delft/Gang';
import { GardenTheme } from './garden/GardenTheme';
import { prefetchGarden } from './garden/assets';
import { GARDEN_FOG } from './garden/daylight';
import { Harbour } from './harbour/Harbour';
import { LobbyTheme } from './LobbyTheme';
import { NightTheme } from './NightTheme';
import { SublimeTheme } from './sublime/SublimeTheme';
import { SUBLIME_FOG, SUMMIT_VEIL } from './sublime/weather';
import { TheaterTheme, THEATER_VEIL } from './theater/TheaterTheme';
import { TempleTheme, TEMPLE_VEIL } from './temple/TempleTheme';
import type { ThemeProps } from './types';
import { CurtainPassage } from './ukiyo/CurtainPassage';
import { UKIYO_FOG } from './ukiyo/look';
import { UkiyoTheme } from './ukiyo/UkiyoTheme';

/** How a theme lights the paintings hung in it. */
export interface SpotSettings {
  /** Colour of the painting lights (about 3000 K). */
  color: string;
  /** Candela; featured works get 1.5×. */
  intensity: number;
  /** Metres out from the wall where the fixture hangs. */
  distance: number;
  /** Metres below the top of the wall. */
  belowCeiling: number;
  /** Instead of hanging from the ceiling: metres above each painting's own centre (open sky, works at many heights). */
  aboveCenter?: number;
  /** Draw the track-light head (off where there is no ceiling to hang it from). */
  fixture: boolean;
  /** Works lit their own way (by painting id), in place of the room's standard light. */
  custom?: Record<string, CustomSpot>;
}

/**
 * A work's own light: where it comes from, as the visitor facing the work sees it, in metres from
 * the canvas centre (to the right, up, out of the wall), and what it is like.
 */
export interface CustomSpot {
  from: [number, number, number];
  /** Where it points, same frame (default: the canvas centre). */
  at?: [number, number, number];
  color?: string;
  /** Candela. */
  intensity: number;
  /** Half-angle of the cone (default: wide enough for the work's pool). */
  angle?: number;
  /** Softness of the cone's edge, 0 (hard) to 1 (default 0.65). */
  penumbra?: number;
  /** Prefer a shadow-casting light, so the frame throws its shadow across the canvas. */
  shadow?: boolean;
  /**
   * A framing projector besides: the canvas evenly lit edge to edge at this strength (emissive), so the
   * spot can be kept low and light the space round the work in the picture's own direction.
   */
  canvas?: number;
  /**
   * The framing light gathered into a pool instead of edge to edge: brightest (peak) round `at` (the
   * canvas's u, v from its lower left), falling to `edge` beyond `radius` (in canvas widths).
   */
  pool?: { at: [number, number]; radius: number; edge: number; peak: number };
}

export interface ThemeEntry {
  Component: ComponentType<ThemeProps>;
  /**
   * Build the gallery only as the visitor nears its door, not when the page
   * opens (scene/OnDemandGallery). Its passage must set store.approachOf on
   * the way in, and show it (atDoorOf) only once store.galleries says 'ready'.
   */
  onDemand?: boolean;
  /** With onDemand: fetches its files ahead of time, in the background, once the visitor is in the lobby. */
  prefetch?: () => Promise<unknown>;
  /**
   * With onDemand: the part that is there from the start. Its lights belong
   * here: the number of lights in the scene must never change, or every
   * material on screen recompiles.
   */
  Standing?: ComponentType<ThemeProps>;
  /** Draws the passage leading into the gallery itself (an approach corridor), in place of the plain one. */
  Passage?: ComponentType<{ passage: PassageData }>;
  spot: SpotSettings;
  /** Wall labels: light card on dark walls reads as glare, so dark rooms use dark acrylic. */
  label: 'light' | 'dark';
  /** Show wall labels beside the works (default true); off where works float with nothing to mount a label on. */
  labels?: boolean;
  /** Fabric panel behind each work, giving it its own bay; omit for none. */
  backing?: string;
  /** Soft fill light for this room only (image-based, so it never leaks into other rooms). */
  environment: EnvironmentSpec;
  /** Brightens or dims this theme's baked light (1 = as baked): an art-direction knob, no re-bake needed. */
  bakeGain?: number;
  ambience: AmbienceBed;
  footsteps: FootstepSurface;
  /** Exponential fog while the visitor is in the room. */
  fog?: { color: string; density: number; /** How fast the fog follows changes (per second; default 1.5). */ ease?: number };
  /**
   * A world of its own: while the visitor is inside, every other room is
   * hidden, so the room may be open to the sky with nothing behind it.
   */
  isolated?: boolean;
  /**
   * With `isolated`: the rooms its passages join it to (the lobby) stay on
   * screen while it is shown, because its corridor and open door look back
   * into them. Its own lights must then reach no further than the room.
   */
  seesBack?: boolean;
  /** The theme draws the room's works itself (as windows of light, say) instead of framed paintings. */
  drawsPaintings?: boolean;
  /** What the veil at the threshold of an isolated gallery is made of (default: the night's starry dark). */
  veil?: VeilLook;
  /**
   * Heavy galleries: built when the page loads and drawn once from these
   * standpoints (room-local x, z, yaw, pitch, as teleportLocal) behind the
   * loading screen, so every model, texture and shader is ready before the
   * visitor sets foot in the lobby.
   */
  warmViews?: readonly (readonly [number, number, number, number])[];
  /** Set false where haze fills the room but the works should stay clear of it (they hang close to the visitor). */
  canvasFog?: boolean;
  /** The works are prints on paper: shown in their own colours, unlit and unvarnished. */
  printSurface?: boolean;
  /** Look of the passage that leads into a room of this theme. */
  passage: { wall: string; floor: string; light: string };
}

/** Theme registry: a new gallery style is one component plus one entry here. */
export const THEMES: Record<ThemeId, ThemeEntry> = {
  lobby: {
    Component: LobbyTheme,
    spot: { color: '#ffe2bd', intensity: 30, distance: 2.4, belowCeiling: 0.8, fixture: true },
    label: 'light',
    environment: { zenith: '#fff6e6', horizon: '#e9dfcf', ground: '#a59a88', intensity: 0.95 },
    ambience: 'lobby',
    footsteps: 'stone',
    passage: { wall: '#b3a998', floor: '#2a2622', light: '#ffe2c0' },
  },
  night: {
    Component: NightTheme,
    spot: { color: '#ffdcb4', intensity: 48, distance: 2.8, belowCeiling: 0.05, fixture: false },
    label: 'dark',
    labels: false,
    environment: { zenith: '#6f88d8', horizon: '#33467d', ground: '#0a0f1e', intensity: 1.6 },
    ambience: 'night',
    footsteps: 'water',
    isolated: true,
    passage: { wall: '#1c2647', floor: '#15171d', light: '#ffcf96' },
  },
  figurative: {
    Component: DelftHouse,
    Standing: HouseLights,
    onDemand: true,
    Passage: DelftGang,
    // The originals hang beside their frames; a soft, warm light keeps them readable in the daylit hall.
    spot: { color: '#fff1dc', intensity: 4, distance: 3.2, belowCeiling: 0.2, fixture: false },
    label: 'light',
    // Daylight bouncing off white plaster and marble: warm, soft, from above.
    environment: { zenith: '#f6eedd', horizon: '#e2d6bf', ground: '#7a6a52', intensity: 0.17 },
    ambience: 'delft',
    footsteps: 'stone',
    isolated: true,
    seesBack: true,
    passage: { wall: '#d9d0bf', floor: '#2a2622', light: '#fff0d8' },
  },
  sublime: {
    Component: SublimeTheme,
    // Open daylight (or storm-dark): a soft, warm key keeps each work readable against the sky.
    spot: { color: '#fff0dc', intensity: 32, distance: 4.5, belowCeiling: 6.5, aboveCenter: 3.6, fixture: false },
    label: 'dark',
    labels: false,
    environment: { zenith: '#a9b6c8', horizon: '#d8c7ad', ground: '#4a4540', intensity: 0.6 },
    ambience: 'sublime',
    footsteps: 'stone',
    // Mutated every frame by the theme: the haze follows the weather.
    fog: SUBLIME_FOG,
    isolated: true,
    veil: SUMMIT_VEIL,
    // Pale as the cloud veil it leads into, so the veil's slices never show against it.
    passage: { wall: '#c9bba8', floor: '#857a6c', light: '#ffe6c4' },
  },
  garden: {
    Component: GardenTheme,
    // Open morning light: only a soft key, so the work reads like the pond round it.
    // (The garden lies 0.6 m below the lobby: GARDEN.floor.)
    spot: { color: '#fff4e2', intensity: 6, distance: 4, belowCeiling: 3.6, fixture: false },
    label: 'dark',
    labels: false,
    environment: { zenith: '#c9d8e6', horizon: '#e9dfc9', ground: '#4c5a36', intensity: 0.5 },
    ambience: 'quiet',
    footsteps: 'stone',
    // Mutated every frame by the theme: morning haze clears toward noon (daylight.ts).
    fog: GARDEN_FOG,
    // The canvases take the fog too: the morning haze is too thin to touch them up close, but the mist on the way in must hide them.
    isolated: true,
    // Built while the visitor is at the harbour; the boat glides on in the mist until it is ready (harbour/Ferry).
    onDemand: true,
    prefetch: prefetchGarden,
    passage: { wall: '#cfc6b2', floor: '#3d3a30', light: '#fff3dc' },
  },
  // Outside the lobby's west door: the harbour the boat to the garden leaves from.
  harbour: {
    Component: Harbour,
    // The door's jambs are part of the harbour's own wall.
    Passage: () => null,
    spot: { color: '#fff4e2', intensity: 0, distance: 4, belowCeiling: 3.6, fixture: false },
    label: 'dark',
    labels: false,
    environment: { zenith: '#c9d8e6', horizon: '#c9d4d6', ground: '#4c5a50', intensity: 0.4 },
    ambience: 'quiet',
    footsteps: 'wood',
    warmViews: [
      [0, 3, 0, 0],
      [0.8, -2, Math.PI, 0.1],
    ],
    passage: { wall: '#b3a998', floor: '#2a2622', light: '#ffe2c0' },
  },
  theater: {
    // The Blender theatre (theater/TheaterTheme): its own baked candlelight; the painting lights add on top.
    Component: TheaterTheme,
    // Each work lit only by its own light (theater/cues.ts raises it when the visitor reaches its bay): a
    // framing projector fills the canvas evenly (canvas), and a low spot from the picture's light
    // direction carries that light out into the bay.
    // Offsets: metres to the right, up, out, as the visitor facing the work sees it.
    spot: {
      color: '#ffe0b0',
      intensity: 14,
      distance: 2.6,
      belowCeiling: 10,
      aboveCenter: 2.6,
      fixture: false,
      custom: {
        // Caravaggio: one hard raking light from high on the right, the angle of the light in the picture
        // (from over the next wing flat), its shaft seen in the smoke; the frame's shadow falls across.
        'calling-st-matthew': { from: [2.3, 4.2, 2.6], at: [0.3, -0.2, 0], color: '#ffe9c8', intensity: 30, angle: 0.5, penumbra: 0.5, shadow: true, canvas: 0.32, pool: { at: [0.62, 0.62], radius: 0.75, edge: 0.62, peak: 1.25 } },
        // Artemisia: only the candle on its stand at her left (scripts/blender/theater.py, painting_candles:
        // keep these in step with it; meta.json paintingCandles has the flame's room-local position).
        'judith-maidservant': { from: [-0.904, 0.145, 0.62], at: [0.15, -0.3, 0], color: '#ffa850', intensity: 2.4, angle: 1.4, penumbra: 1, canvas: 0.32, pool: { at: [0.3, 0.6], radius: 0.8, edge: 0.6, peak: 1.25 } },
        // La Tour: the candle on the little table at her left, below the picture's middle; aimed a little
        // down, so it lights the table top as well as the canvas.
        'penitent-magdalen': { from: [-0.674, -0.427, 0.55], at: [0.2, -0.6, 0], color: '#ffa850', intensity: 2.6, angle: 1.45, penumbra: 1, canvas: 0.31, pool: { at: [0.42, 0.45], radius: 0.75, edge: 0.6, peak: 1.25 } },
        // Velázquez: broad, soft daylight from the right, as from the windows down the side of the room:
        // brightest at the canvas's right edge, falling off across it. Kept inside the bay (the wing flat
        // beyond is at 2.5 m to the right): from further off it lit the flats too.
        'las-meninas': { from: [2.0, 1.1, 1.7], at: [-1.0, -0.2, 0], color: '#f0e4cf', intensity: 12, angle: 0.8, penumbra: 1, canvas: 0.38, pool: { at: [0.78, 0.55], radius: 0.85, edge: 0.65, peak: 1.2 } },
        // Rembrandt: a stage lamp high on the left, its pool on the captain, the lieutenant and the girl.
        'night-watch': { from: [-2.2, 5.0, 5.5], at: [0.3, -0.7, 0], color: '#ffd8a0', intensity: 70, angle: 0.36, penumbra: 0.9, shadow: true, canvas: 0.34, pool: { at: [0.5, 0.36], radius: 0.6, edge: 0.45, peak: 1.5 } },
      },
    },
    label: 'dark',
    labels: false,
    // Dark and warm: only the gilt takes much of it (as reflection); the bake carries the light.
    // Cool from above, warm round the sides: the gilt picks up a little of both.
    environment: { zenith: '#232a38', horizon: '#5a4430', ground: '#140d08', intensity: 0.8 },
    // An empty wooden theatre: its long dark tail, boots on boards, creaks, a harpsichord far off (audio/ambience.ts).
    ambience: 'theater',
    footsteps: 'wood',
    isolated: true,
    veil: THEATER_VEIL,
    // Stage smoke: a thin, cool haze, enough to show the shafts of light and to let the far house sink into the dark.
    fog: { color: '#07080b', density: 0.012 },
    passage: { wall: '#2a2420', floor: '#1c1815', light: '#ffd9a0' },
  },
  temple: {
    // Raphael's hall (temple/TempleTheme): built and lit in Blender, open to the sky, the sea and the grove.
    Component: TempleTheme,
    // Broad daylight: each picture evenly lit (canvas), with only a faint spot for the frame's gilding.
    spot: {
      color: '#fff1da',
      intensity: 5,
      distance: 2.4,
      belowCeiling: 8,
      aboveCenter: 2.6,
      fixture: false,
      custom: {
        'bacchus-ariadne': { from: [0.5, 2.0, 2.2], intensity: 4, canvas: 0.62 },
        'sistine-madonna': { from: [0, 2.2, 2.6], intensity: 5, canvas: 0.6 },
        'birth-of-venus': { from: [0, 2.6, 2.6], intensity: 7, canvas: 0.56 },
        primavera: { from: [0, 2.6, 2.6], intensity: 7, canvas: 0.62 },
        'school-of-athens': { from: [0, 1.5, 5], intensity: 0, canvas: 0.72 },
      },
    },
    label: 'light',
    labels: false,
    environment: { zenith: '#a9c4e6', horizon: '#f3e6cc', ground: '#8a7a62', intensity: 0.5 },
    ambience: 'temple',
    footsteps: 'stone',
    isolated: true,
    veil: TEMPLE_VEIL,
    warmViews: [
      [0, -4, 0, 0.1],
      [0, -25, Math.PI / 2, 0],
      [0, -25, -Math.PI / 2, 0],
      [0, -26, 0, 0.1],
    ],
    passage: { wall: '#7d6b4c', floor: '#4a3f30', light: '#ffe6bb' },
  },
  ukiyo: {
    Component: UkiyoTheme,
    Passage: CurtainPassage,
    // Open sky: a soft key from above each print, as on the summit.
    spot: { color: '#fff3e0', intensity: 10, distance: 3, belowCeiling: 3, aboveCenter: 2.4, fixture: false },
    label: 'dark',
    labels: false,
    printSurface: true,
    canvasFog: false,
    environment: { zenith: '#b9c6d6', horizon: '#efe3c8', ground: '#2a4a74', intensity: 0.6 },
    // No bed of its own: the sea, the rain and the rest rise through the cloth (ambience.setShore, setFloatingWorld).
    ambience: 'quiet',
    footsteps: 'boardwalk',
    // Each station's weather has shaders of its own: draw them once behind the loading screen.
    warmViews: [
      [0, -2.5, 0, 0.05],
      [4, -20, -1.4, 0.02],
      [-10.2, -35.4, -1.35, 0.08],
    ],
    // Mutated every frame by the theme: the haze takes each station's horizon colour.
    fog: UKIYO_FOG,
    isolated: true,
    passage: { wall: '#1d1a17', floor: '#3a2a1e', light: '#ffd9a8' },
  },
};
