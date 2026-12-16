import type { ComponentType } from 'react';
import type { ThemeId } from '../../content/types';
import type { AmbienceBed, FootstepSurface } from '../../audio/ambience';
import type { EnvironmentSpec } from '../RoomEnvironment';
import type { Passage as PassageData } from '../../world/world';
import type { VeilLook } from '../ThresholdVeil';
import { DelftHouse } from './delft/DelftHouse';
import { DelftGang } from './delft/Gang';
import { GardenTheme } from './garden/GardenTheme';
import { MORNING } from './garden/GardenSky';
import { GARDEN_FOG } from './garden/daylight';
import { LobbyTheme } from './LobbyTheme';
import { NightTheme } from './NightTheme';
import { SublimeTheme } from './sublime/SublimeTheme';
import { SUBLIME_FOG, SUMMIT_VEIL } from './sublime/weather';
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
}

export interface ThemeEntry {
  Component: ComponentType<ThemeProps>;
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
    // The gang, the hall, the kitchen and the courtyard, each seen once.
    warmViews: [
      [0, 15, 0, 0],
      [0, 12, 0, 0],
      [0, 10.2, 0, 0],
      [0, 8.4, 0, 0.02],
      [0, 6, Math.PI, 0.1],
      [-2.3, 4.9, Math.PI / 2, -0.05],
      [-4.5, 3.4, Math.PI / 2 + 0.6, -0.15],
      [-6.3, 4.4, -Math.PI / 2, 0],
      [0, 4.1, 0, 0],
      [0.3, 0.2, 0.3, 0],
      [-1.1, -3, 0, 0],
      [0.3, -0.5, Math.PI, 0.05],
      [1.1, 5, -Math.PI / 2, 0],
      [4.7, 5, -Math.PI / 2, -0.2],
      [4.7, 9, Math.PI, -0.3],
      [8, 6, -Math.PI / 2, 0.1],
      [9, 4, Math.PI / 2, 0.15],
      [9, 13, 0, 0.05],
    ],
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
    veil: MORNING.veil,
    warmViews: [
      [0, 12.8, 0, 0],
      [-2.6, -1.4, 0.2, 0],
      [-4.6, -7, 0.6, 0],
      [13.5, -9.5, 0.9, 0],
    ],
    passage: { wall: '#cfc6b2', floor: '#3d3a30', light: '#fff3dc' },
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
    // Skeleton: borrowed beds; the sea, wind chimes and wooden boards come later.
    ambience: 'quiet',
    footsteps: 'stone',
    // Mutated every frame by the theme: the haze takes each station's horizon colour.
    fog: UKIYO_FOG,
    isolated: true,
    passage: { wall: '#1d1a17', floor: '#3a2a1e', light: '#ffd9a8' },
  },
};
