import { useTranslation } from '@i18n';
import { SegmentedControl } from '../ui/SegmentedControl';
import { setReadingMode, useReadingMode } from './readingModeStore';
import styles from './RightDock.module.css';

type Mode = 'authoring' | 'reading';

/** End of the canvas toolbar: the switch between editing and reading. Figma CanvasToolbar › View mode. */
export function CanvasContextBar() {
  const { val } = useTranslation();
  const reading = useReadingMode();
  const t = (key: string) => val({ key: `canvasBlocks.chrome.${key}` });

  return (
    <div className={`${styles.bar} print-hide`}>
      <SegmentedControl<Mode>
        ariaLabel={t('viewMode')}
        value={reading ? 'reading' : 'authoring'}
        options={[
          { value: 'authoring', label: t('authoring') },
          { value: 'reading', label: t('reading') },
        ]}
        onChange={(mode) => setReadingMode(mode === 'reading')}
      />
    </div>
  );
}
