import type { ReactNode } from 'react';
import { SectionHeader } from '../designNext/ui';
import styles from './SettingsRow.module.css';

interface SettingsRowProps {
  /** Figma `Title`. */
  title: string;
  /** Figma `Description`. */
  hint?: ReactNode;
  /** Figma `Control`: SegmentedControl, Select, Toggle, Button or a read-only value. */
  children?: ReactNode;
  /** Id of the control, so the title labels it. */
  htmlFor?: string;
}

/** One setting: title and hint on the start side, the control on the end side. Figma: 01.4 Molecules / SettingsRow. */
export function SettingsRow({ title, hint, children, htmlFor }: SettingsRowProps) {
  const Title = htmlFor ? 'label' : 'span';
  return (
    <div className={styles.row}>
      <div className={styles.text}>
        <Title className={styles.title} htmlFor={htmlFor} dir="auto">{title}</Title>
        {hint && <span className={styles.hint} dir="auto">{hint}</span>}
      </div>
      {children && <div className={styles.control}>{children}</div>}
    </div>
  );
}

/** A titled group of SettingsRows in one card (Figma: SectionHeader + ListCard Style=Flush). */
export function SettingsGroup({ title, count, action, children }: { title?: string; count?: number; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={styles.group}>
      {title && <SectionHeader title={title} count={count} action={action} />}
      <div className={styles.card}>{children}</div>
    </section>
  );
}
