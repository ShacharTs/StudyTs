import React, { useState, useEffect } from 'react';
import { UI_SCALE_CONFIG, ThemeContext, type BlockStyle, type UiScale, type ThemeMode } from './ThemeContext';
import { STORAGE_KEYS } from '@core/shared/storageKeys';
import { readPref, writePref } from '@core/shared/prefs';
import { setUserScale } from './screenScale';

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [blockStyle, setBlockStyleState] = useState<BlockStyle>(() => {
    const saved = (readPref(STORAGE_KEYS.blockStyle) || readPref('complexity_blockstyle')) as BlockStyle;
    return saved === 'filled' || saved === 'ghost' ? saved : 'outline';
  });

  const [uiScale, setUiScaleState] = useState<UiScale>(() => {
    const saved = readPref(STORAGE_KEYS.uiScale) as UiScale;
    return saved && saved in UI_SCALE_CONFIG ? saved : 'default';
  });

  const [mode, setModeState] = useState<ThemeMode>(() => {
    const saved = readPref(STORAGE_KEYS.themeMode) as ThemeMode;
    if (saved === 'light' || saved === 'dark') return saved;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    return 'dark';
  });

  const setBlockStyle = (newStyle: BlockStyle) => {
    setBlockStyleState(newStyle);
    writePref(STORAGE_KEYS.blockStyle, newStyle);
  };

  const setUiScale = (newScale: UiScale) => {
    setUiScaleState(newScale);
    writePref(STORAGE_KEYS.uiScale, newScale);
  };

  const setMode = (newMode: ThemeMode) => {
    setModeState(newMode);
    writePref(STORAGE_KEYS.themeMode, newMode);
  };

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', mode);
    // designNext.css stays scoped to this attribute: its light block needs the extra specificity to beat designTokens.css.
    root.setAttribute('data-design', 'next');
    const outlineFill = mode === 'light' ? '#f0efec' : '#1b1b21';
    const nf = blockStyle === 'filled' ? 'var(--ac-18)' : blockStyle === 'ghost' ? 'transparent' : outlineFill;
    root.style.setProperty('--nf', nf);

    setUserScale(UI_SCALE_CONFIG[uiScale]?.factor ?? 1.0);
  }, [blockStyle, uiScale, mode]);

  return (
    <ThemeContext.Provider
      value={{ blockStyle, setBlockStyle, uiScale, setUiScale, mode, setMode }}
    >
      {children}
    </ThemeContext.Provider>
  );
};
