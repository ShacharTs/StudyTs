import type { ReactNode } from 'react';
import styles from './shared.module.css';

/** A shortcut hint in the mono face. Always LTR so "Ctrl K" never reorders in RTL. */
export function KbdBadge({ children }: { children: ReactNode }) {
  return <kbd className={styles.kbd} dir="ltr">{children}</kbd>;
}
