import type { ReactNode } from 'react';
import styles from './Pill.module.css';

/** Same names as the Figma Pill `Tone` variant, in lower case. */
export type PillTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

interface PillProps {
  tone: PillTone;
  /** Figma `Show dot`. */
  showDot?: boolean;
  children: ReactNode;
}

/** A short status or code chip (course code, topic kind, exception state). Figma: 01.3 Atoms / Pill. */
export function Pill({ tone, showDot = false, children }: PillProps) {
  return (
    <span className={`${styles.pill} ${styles[tone]}`} dir="auto">
      {showDot && <span className={styles.dot} aria-hidden="true" />}
      {children}
    </span>
  );
}
