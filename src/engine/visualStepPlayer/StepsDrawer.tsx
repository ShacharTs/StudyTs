import { useRef, type KeyboardEvent } from 'react';
import { formatDuration, totalDurationMs, type StepRow } from './stepsModel';
import styles from './StepsDrawer.module.css';

interface StepsDrawerProps {
  rows: StepRow[];
  currentIndex: number;
  onSeek: (index: number) => void;
  labels: { title: string; why: string };
}

/** Lists every step by what changed; the current one also shows why. Presentational: the parent owns the playhead. */
export function StepsDrawer({ rows, currentIndex, onSeek, labels }: StepsDrawerProps) {
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const moveFocus = (event: KeyboardEvent, from: number) => {
    const last = rows.length - 1;
    const target = event.key === 'ArrowDown' ? Math.min(last, from + 1) : event.key === 'ArrowUp' ? Math.max(0, from - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (target === null) return;
    event.preventDefault();
    itemRefs.current[target]?.focus();
  };

  return (
    <aside className={styles.drawer} aria-label={labels.title}>
      <header className={styles.head}>
        <span className={styles.title}>{labels.title}</span>
        <span className={styles.total}>{rows.length} · {formatDuration(totalDurationMs(rows))}</span>
      </header>
      <ol className={styles.list}>
        {rows.map((row) => {
          const isCurrent = row.index === currentIndex;
          return (
            <li key={row.index}>
              <button
                type="button"
                ref={(el) => { itemRefs.current[row.index] = el; }}
                className={styles.step}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => onSeek(row.index)}
                onKeyDown={(event) => moveFocus(event, row.index)}
              >
                <span className={styles.meta}>
                  <span className={styles.num}>{row.index + 1}</span>
                  <span className={styles.dur}>{formatDuration(row.durationMs)}</span>
                </span>
                <span className={styles.headline} dir="auto">{row.headline}</span>
                {row.detail && <span className={styles.detail} dir="auto">{row.detail}</span>}
                {isCurrent && row.why && (
                  <span className={styles.why} dir="auto">
                    <span className={styles.whyLabel}>{labels.why}</span>
                    {row.why}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
