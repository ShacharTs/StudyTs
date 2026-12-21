/**
 * Theme Context: light/dark mode, UI scale and block style (outline, filled, ghost).
 * The accent is always blue and lives in styles/designTokens.css, so it is not a setting.
 */

import { createContext, useContext } from 'react';

export type BlockStyle = 'outline' | 'filled' | 'ghost';
export type UiScale = 'default' | 'medium' | 'large' | 'xlarge';
export type ThemeMode = 'light' | 'dark';

export const UI_SCALE_CONFIG: Record<
  UiScale,
  { labelKey: string; factor: number; percent: string; descriptionKey: string }
> = {
  default: { labelKey: 'appearance.uiScale.default', factor: 1.0, percent: '100%', descriptionKey: 'appearance.uiScale.defaultDesc' },
  medium: { labelKey: 'appearance.uiScale.medium', factor: 1.15, percent: '115%', descriptionKey: 'appearance.uiScale.mediumDesc' },
  large: { labelKey: 'appearance.uiScale.large', factor: 1.3, percent: '130%', descriptionKey: 'appearance.uiScale.largeDesc' },
  xlarge: { labelKey: 'appearance.uiScale.xlarge', factor: 1.45, percent: '145%', descriptionKey: 'appearance.uiScale.xlargeDesc' },
};

export interface ThemeContextType {
  blockStyle: BlockStyle;
  setBlockStyle: (style: BlockStyle) => void;
  uiScale: UiScale;
  setUiScale: (scale: UiScale) => void;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

export const ThemeContext = createContext<ThemeContextType>({
  blockStyle: 'outline',
  setBlockStyle: () => {},
  uiScale: 'default',
  setUiScale: () => {},
  mode: 'dark',
  setMode: () => {},
});

export const useTheme = () => useContext(ThemeContext);
