import { Sparkles } from 'lucide-react';
import { useAiTaskStatus } from '@ai/useAiTaskStatus';
import { translateAppShell, useTranslation } from '@i18n';
import styles from './SidebarRail.module.css';

/** The AI icon with a dot only while a task runs or the last one failed; the normal state shows nothing. */
export function AiRailIcon() {
  const [status] = useAiTaskStatus();
  const { lang } = useTranslation();
  const tone = status === 'working' ? 'working' : status === 'error' ? 'error' : null;
  return (
    <>
      <Sparkles size={15} aria-hidden="true" />
      {tone && (
        <span
          role="img"
          aria-label={translateAppShell(tone === 'working' ? 'buttons.aiWorking' : 'buttons.aiFailed', lang)}
          className={tone === 'working' ? styles.statusDotWorking : styles.statusDotError}
        />
      )}
    </>
  );
}
