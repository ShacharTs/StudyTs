import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import styles from './EmptyState.module.css';

interface EmptyStateProps {
  icon: LucideIcon;
  /** Figma `Title`. */
  title: string;
  /** Figma `Hint`. */
  hint?: string;
  /** Figma `Show actions` with Primary/Secondary: pass the Buttons. */
  actions?: ReactNode;
}

/** What a region shows when it has nothing yet. Figma: 01.4 Molecules / EmptyState. */
export function EmptyState({ icon: Icon, title, hint, actions }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      <span className={styles.tile} aria-hidden="true">
        <Icon className={styles.icon} />
      </span>
      <h2 className={styles.title} dir="auto">{title}</h2>
      {hint && <p className={styles.hint} dir="auto">{hint}</p>}
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}
