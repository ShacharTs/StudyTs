import React from 'react';
import { useTheme, UI_SCALE_CONFIG, type UiScale, type ThemeMode } from '../../core/theme/ThemeContext';
import { useLanguageSetting } from '../../i18n/languageContext';
import { SETTINGS_TEXT } from '../../i18n/dictionary';
import { translateAppShell } from '../../i18n/appShell/translateAppShell';
import { SegmentedControl, Select } from '../designNext/ui';
import { SettingsGroup, SettingsRow } from './SettingsRow';
import styles from './SettingsRow.module.css';

const UI_SCALES: UiScale[] = ['default', 'medium', 'large', 'xlarge'];
const THEME_MODES: ThemeMode[] = ['dark', 'light'];

interface AppearanceSettingsTabProps {
  val: (input?: unknown) => string;
}

/** Figma 04 Settings · Appearance: one "Look" card with theme, UI scale and language. */
export const AppearanceSettingsTab: React.FC<AppearanceSettingsTabProps> = ({ val }) => {
  const { uiScale, setUiScale, mode, setMode } = useTheme();
  const { lang, setLang, languages } = useLanguageSetting();

  return (
    <SettingsGroup title={val(SETTINGS_TEXT.sectionLook)}>
      <SettingsRow title={val(SETTINGS_TEXT.themeTitle)} hint={val(SETTINGS_TEXT.themeHint)}>
        <SegmentedControl
          ariaLabel={val(SETTINGS_TEXT.themeTitle)}
          value={mode}
          options={THEME_MODES.map((m) => ({ value: m, label: val(m === 'light' ? SETTINGS_TEXT.themeModeLight : SETTINGS_TEXT.themeModeDark) }))}
          onChange={setMode}
        />
      </SettingsRow>
      <SettingsRow title={val(SETTINGS_TEXT.uiScaleRowTitle)} hint={val(SETTINGS_TEXT.uiScaleHint)}>
        <SegmentedControl
          ariaLabel={val(SETTINGS_TEXT.uiScaleRowTitle)}
          value={uiScale}
          options={UI_SCALES.map((key) => ({ value: key, label: translateAppShell(UI_SCALE_CONFIG[key].labelKey, lang) }))}
          onChange={setUiScale}
        />
      </SettingsRow>
      <SettingsRow title={val(SETTINGS_TEXT.language)} hint={val(SETTINGS_TEXT.languageHint)} htmlFor="settings-language">
        <span className={styles.select}>
          <Select id="settings-language" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)}>
            {languages.map((item) => (
              <option key={item.id} value={item.id}>{item.nativeName || item.label}</option>
            ))}
          </Select>
        </span>
      </SettingsRow>
    </SettingsGroup>
  );
};
