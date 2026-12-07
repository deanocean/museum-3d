import type { ComponentType } from 'react';
import type { ThemeId } from '../../content/types';
import type { SpotSettings } from '../Painting';
import { LobbyTheme } from './LobbyTheme';
import { NIGHT_SPOT, NightTheme } from './NightTheme';
import type { ThemeProps } from './types';

export interface ThemeEntry {
  Component: ComponentType<ThemeProps>;
  /** How paintings in rooms of this theme are lit. */
  spot: SpotSettings;
}

/** Theme registry: a new gallery style is one component plus one entry here. */
export const THEMES: Record<ThemeId, ThemeEntry> = {
  lobby: { Component: LobbyTheme, spot: { color: '#fff1de', intensity: 30, distance: 2.4, height: 6.2, fixture: true } },
  night: { Component: NightTheme, spot: NIGHT_SPOT },
};
