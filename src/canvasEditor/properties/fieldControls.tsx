import { useTranslation } from '@i18n';
import styles from './PropertiesPanel.module.css';

/**
 * Mirrors --sticky-bg in variables.css: a sticky note with no fill renders this yellow, so the swatch must show it too.
 * A colour input needs a literal hex value, so the CSS variable cannot be used here.
 */
// eslint-disable-next-line no-restricted-syntax -- must equal the --sticky-bg token; colour inputs take hex only
export const STICKY_BG_HEX = '#fde68a';

/** Own component so the translated label comes from a hook, not from the plain render helpers. */
export function NoColorButton({ disabled, onClear }: { disabled: boolean; onClear: () => void }) {
  const { val } = useTranslation();
  const label = val({ key: 'canvasBlocks.properties.noColor' });
  return (
    <button
      type="button"
      className={styles.clearColor}
      disabled={disabled}
      title={label}
      aria-label={label}
      onClick={onClear}
    >
      ×
    </button>
  );
}
