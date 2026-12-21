/**
 * Loading indicator shown while a page, a lesson or a lazy module loads: centred in the space it is given, always
 * moving, says what is loading, and turns into a clear "not loading" state with a retry when it takes too long.
 */

import React, { useEffect, useState } from 'react';
import styles from './PageLoading.module.css';

const SLOW_AFTER_MS = 8000;
const STALLED_AFTER_MS = 25000;

export interface PageLoadingProps {
  /** What is loading, short ("Loading..."). Comes from the caller: this engine component has no i18n. */
  label?: string;
  /** The name of the thing being loaded, such as a lesson title. */
  detail?: string;
  /** Shown once loading takes longer than usual. */
  slowLabel?: string;
  /** Shown instead of the spinner when loading seems stuck; with `onRetry` a retry button follows. */
  stalledLabel?: string;
  retryLabel?: string;
  onRetry?: () => void;
}

type Phase = 'loading' | 'slow' | 'stalled';

function usePhase(): Phase {
  const [phase, setPhase] = useState<Phase>('loading');
  useEffect(() => {
    const slow = window.setTimeout(() => setPhase('slow'), SLOW_AFTER_MS);
    const stalled = window.setTimeout(() => setPhase('stalled'), STALLED_AFTER_MS);
    return () => {
      window.clearTimeout(slow);
      window.clearTimeout(stalled);
    };
  }, []);
  return phase;
}

function Stalled({ label, retryLabel, onRetry }: { label: string; retryLabel?: string; onRetry?: () => void }) {
  return (
    <>
      <div className={styles.stalled}>{label}</div>
      {onRetry && retryLabel && <button type="button" className={styles.retry} onClick={onRetry}>{retryLabel}</button>}
    </>
  );
}

// The "still working" note, once loading has taken longer than expected.
function SlowNote({ phase, label }: { phase: string; label?: string }) {
  if (phase === 'loading' || !label) return null;
  return <div className={styles.note}>{label}</div>;
}

export const PageLoading: React.FC<PageLoadingProps> = ({ label, detail, slowLabel, stalledLabel, retryLabel, onRetry }) => {
  const phase = usePhase();
  const stalled = phase === 'stalled' && stalledLabel !== undefined;
  return (
    <div className={`unselectable ${styles.loadingContainer}`} role="status" aria-live="polite" data-phase={stalled ? 'stalled' : phase}>
      {!stalled && <div className={styles.spinner} />}
      {label && <div className={styles.loadingText}>{label}</div>}
      {detail && <div className={styles.detail} dir="auto">{detail}</div>}
      {!stalled && <SlowNote phase={phase} label={slowLabel} />}
      {stalled && <Stalled label={stalledLabel} retryLabel={retryLabel} onRetry={onRetry} />}
    </div>
  );
};
