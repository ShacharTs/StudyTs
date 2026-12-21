import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import styles from './PropertiesPanel.module.css';

interface PropertySectionProps {
  id: string;
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/**
 * Folding section. The body stays mounted when folded so the fold can animate; `inert` keeps
 * its controls out of the tab order and the accessibility tree while it is closed.
 */
export function PropertySection({ id, title, open, onToggle, children }: PropertySectionProps) {
  const bodyId = `prop-section-${id}`;
  return (
    <section className={styles.section}>
      <button
        type="button"
        className={styles.sectionHead}
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
      >
        <ChevronDown size={10} aria-hidden="true" className={open ? styles.chevronOpen : styles.chevron} />
        <span>{title}</span>
      </button>
      <div id={bodyId} className={open ? styles.body : `${styles.body} ${styles.bodyFolded}`} {...(open ? {} : { inert: '' })}>
        <div className={styles.bodyInner}>{children}</div>
      </div>
    </section>
  );
}
