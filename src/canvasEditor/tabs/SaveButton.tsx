import { AlertCircle, CheckCircle2, Loader2, Save, type LucideIcon } from 'lucide-react';
import { useCanvasStore } from '@canvasStore';
import { useTranslation } from '@i18n';
import { saveNow } from '../saving/sceneSaving';
import styles from './SaveButton.module.css';

type SaveStatusKey = 'idle' | 'saving' | 'saved' | 'error';

// Saving is the only state that blocks the click; the icon tints and shape change with the same status,
// and the visible label already names the state, so colour is never the only cue.
const STATUS_ICON: Record<SaveStatusKey, { Icon: LucideIcon; className: string }> = {
  idle: { Icon: Save, className: styles.iconIdle },
  saving: { Icon: Loader2, className: styles.iconSaving },
  saved: { Icon: CheckCircle2, className: styles.iconSaved },
  error: { Icon: AlertCircle, className: styles.iconError },
};

/** Save pill: a status icon and label that follow the shared save status (Save → Saving… → Saved). */
export function SaveButton({ id }: { id?: string }) {
  const status = useCanvasStore((s) => s.saveStatus);
  const { val } = useTranslation();
  const { Icon, className } = STATUS_ICON[status];
  return (
    <button
      id={id}
      className={styles.pill}
      onClick={() => void saveNow()}
      disabled={status === 'saving'}
      title={val({ key: 'canvasBlocks.ribbon.save.title' })}
    >
      <Icon size={16} className={`${styles.icon} ${className}`} aria-hidden="true" />
      {val({ key: `canvasBlocks.ribbon.save.${status}` })}
    </button>
  );
}
