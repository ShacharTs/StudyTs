/** Shut down StudyTs: asks once, stops the app, and then shows the closing steps so it never just goes blank. */
import { useState } from 'react';
import { Power } from 'lucide-react';
import { Button } from '../designNext/ui';
import { stopStudyTs } from './stopStudyTs';
import { ShutdownProgress, type ShutdownProgressText } from './ShutdownProgress';
import css from './ShutdownControl.module.css';
import { areaLog } from '../../core/logger';

const settingsLog = areaLog('settings');

export interface ShutdownText {
  button: string;
  ask: string;
  confirm: string;
  cancel: string;
  progress: ShutdownProgressText;
  failed: string;
}

type Phase = 'idle' | 'asking' | 'stopping' | 'stopped' | 'failed';

export function ShutdownControl({ text }: { text: ShutdownText }) {
  const [phase, setPhase] = useState<Phase>('idle');

  const shutDown = () => {
    setPhase('stopping');
    stopStudyTs().then(
      () => setPhase('stopped'),
      (error: unknown) => {
        settingsLog.warn('Shutting down failed', undefined, error);
        setPhase('failed');
      },
    );
  };

  return (
    <div className={css.box}>
      {phase === 'asking' || phase === 'stopping' ? (
        <>
          <p className={css.ask}>{text.ask}</p>
          <div className={css.row}>
            <Button size="sm" disabled={phase === 'stopping'} onClick={() => setPhase('idle')}>{text.cancel}</Button>
            <Button variant="danger" size="sm" disabled={phase === 'stopping'} onClick={shutDown}>{text.confirm}</Button>
          </div>
        </>
      ) : (
        <Button variant="ghost" size="sm" icon={Power} onClick={() => setPhase('asking')}>{text.button}</Button>
      )}
      {phase === 'failed' && <p className={css.failed} role="alert">{text.failed}</p>}
      {phase === 'stopped' && <ShutdownProgress text={text.progress} />}
    </div>
  );
}
