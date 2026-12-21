import { useEffect, useRef } from 'react';
import type { ClipVisualSpec as VisualSpec } from '@core/types/visualSpec';
import { PLAYER_TEXT, useTranslation } from '@i18n';
import styles from './ClipLessonPlayer.module.css';

interface LessonNotesProps {
  spec: VisualSpec;
  /** The narration the playhead is in, in time order; -1 before the first. */
  current: number;
  onJump: (ms: number) => void;
}

// The lesson's spoken lines in time order, so the space under the player reads as notes. Pressing one jumps to its step.
export function LessonNotes({ spec, current, onJump }: LessonNotesProps) {
  const { val } = useTranslation();
  const lines = [...spec.narrations].sort((a, b) => a.timing.startTime - b.timing.startTime);
  const listRef = useRef<HTMLOListElement>(null);

  // The current note stays in view while the lesson plays.
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="step"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [current]);

  const step = val(PLAYER_TEXT.notesStep).replace('{n}', String(Math.max(1, current + 1))).replace('{total}', String(lines.length));
  return (
    <section className={styles.notes} aria-label={val(PLAYER_TEXT.notesTitle)}>
      <header className={styles.notesHeader}>
        <span className={styles.notesTitle}>{val(PLAYER_TEXT.notesTitle)}</span>
        {lines.length > 0 && <span className={styles.notesStep}>{step}</span>}
      </header>
      {lines.length === 0 ? (
        <p className={styles.notesEmpty}>{val(PLAYER_TEXT.notesEmpty)}</p>
      ) : (
        <ol className={styles.notesList} ref={listRef}>
          {lines.map((line, index) => (
            <li key={line.id}>
              <button
                type="button"
                className={styles.note}
                aria-current={index === current ? 'step' : undefined}
                aria-label={`${val(PLAYER_TEXT.notesJump).replace('{n}', String(index + 1))}: ${line.text}`}
                onClick={() => onJump(line.timing.startTime * 1000)}
              >
                <span className={styles.noteNumber}>{index + 1}</span>
                <span className={styles.noteText} dir="auto">{line.text}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
