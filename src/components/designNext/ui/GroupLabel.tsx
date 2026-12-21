import type { ReactNode } from 'react';
import styles from './shared.module.css';

/** Micro-caps group or column label (Label/Micro Caps). Figma: 01.3 Atoms / GroupLabel. */
export function GroupLabel({ children, as: Tag = 'span' }: { children: ReactNode; as?: 'span' | 'h2' | 'h3' }) {
  return <Tag className={styles.label} dir="auto">{children}</Tag>;
}
