/** "Are you sure?" before StudyTs stops, opened from the rail's power icon. Cancel takes the focus, so Enter never stops it by accident. */
import { useState } from 'react';
import { AppDialog } from '../designNext/ui/AppDialog';
import { areaLog } from '../../core/logger';
import { ShutdownProgress } from './ShutdownProgress';
import type { ShutdownText } from './ShutdownControl';
import { stopStudyTs } from './stopStudyTs';
import css from './ShutdownControl.module.css';

const shutdownLog = areaLog('settings');

export function ShutdownDialog({ open, onClose, text }: { open: boolean; onClose: () => void; text: ShutdownText }) {
  const [phase, setPhase] = useState<'asking' | 'stopped' | 'failed'>('asking');

  const confirm = () => {
    stopStudyTs().then(
      () => setPhase('stopped'),
      (error: unknown) => {
        shutdownLog.warn('Shutting down failed', undefined, error);
        setPhase('failed');
      },
    );
  };

  if (!open) return null;
  if (phase === 'stopped') return <ShutdownProgress text={text.progress} />;
  return (
    <AppDialog
      open={open}
      onOpenChange={(next: boolean) => { if (!next) { setPhase('asking'); onClose(); } }}
      title={text.button}
      description={text.ask}
      confirm={{ label: text.confirm, cancelLabel: text.cancel, onConfirm: confirm }}
    >
      {phase === 'failed' && <p className={css.failed} role="alert">{text.failed}</p>}
    </AppDialog>
  );
}
