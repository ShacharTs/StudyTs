import type { ReactNode } from 'react';
import styles from './shared.module.css';

interface SectionHeaderProps {
  /** Figma `Title`. */
  title: string;
  /** Figma `Count` (shown when `Show count` is on). Two digits, like the design: 3 → "03". */
  count?: number;
  /** Figma `Action`: usually `<Button variant="ghost" size="sm">`. */
  action?: ReactNode;
  id?: string;
}

/** Region heading inside a page. Figma: 01.4 Molecules / SectionHeader. */
export function SectionHeader({ title, count, action, id }: SectionHeaderProps) {
  return (
    <div className={styles.header}>
      <h2 id={id} className={styles.title} dir="auto">{title}</h2>
      {count !== undefined && <span className={styles.count}>{String(count).padStart(2, '0')}</span>}
      <span className={styles.spacer} />
      {action}
    </div>
  );
}
