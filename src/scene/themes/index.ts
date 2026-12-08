import type { ComponentType } from 'react';
import type { ThemeId } from '../../content/types';
import type { AmbienceBed, FootstepSurface } from '../../audio/ambience';
import type { EnvironmentSpec } from '../RoomEnvironment';
import { LobbyTheme } from './LobbyTheme';
import { NightTheme } from './NightTheme';
import type { ThemeProps } from './types';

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
  /** Draw the track-light head (off where there is no ceiling to hang it from). */
  fixture: boolean;
}

export interface ThemeEntry {
  Component: ComponentType<ThemeProps>;
  spot: SpotSettings;
  /** Wall labels: light card on dark walls reads as glare, so dark rooms use dark acrylic. */
  label: 'light' | 'dark';
  /** Fabric panel behind each work, giving it its own bay; omit for none. */
  backing?: string;
  /** Soft fill light for this room only (image-based, so it never leaks into other rooms). */
  environment: EnvironmentSpec;
  /** Brightens or dims this theme's baked light (1 = as baked): an art-direction knob, no re-bake needed. */
  bakeGain?: number;
  ambience: AmbienceBed;
  footsteps: FootstepSurface;
  /** Exponential fog while the visitor is in the room. */
  fog?: { color: string; density: number };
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
    spot: { color: '#ffd3a1', intensity: 46, distance: 2.9, belowCeiling: 0.1, fixture: false },
    label: 'dark',
    backing: '#26325e',
    environment: { zenith: '#5a74c9', horizon: '#26355f', ground: '#05070d', intensity: 1.25 },
    bakeGain: 1.6,
    ambience: 'night',
    footsteps: 'stone',
    fog: { color: '#05080f', density: 0.03 },
    passage: { wall: '#1c2647', floor: '#15171d', light: '#ffcf96' },
  },
};
