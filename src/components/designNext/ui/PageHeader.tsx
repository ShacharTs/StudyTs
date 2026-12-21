import type { ReactNode } from 'react';
import styles from './PageHeader.module.css';

interface PageHeaderProps {
  /** Figma `Title` (Display/Page Title). */
  title: string;
  /** Figma `Summary`: the mono line beside the title (Layout=Inline). */
  summary?: string;
  /** Figma `Eyebrow`: micro-caps line above the title (Layout=Stacked). */
  eyebrow?: string;
  /** Figma `Intro`: the sentence under the title (Layout=Stacked). */
  intro?: string;
  /** Up to three Buttons: tertiary ghost, secondary, primary. */
  actions?: ReactNode;
  /** Anything that belongs between the title and the actions, such as the update prompt. */
  children?: ReactNode;
}

/** The top of a page's content area. Figma: 01.5 Organisms / PageHeader. Eyebrow or intro switch it to the Stacked layout. */
export function PageHeader({ title, summary, eyebrow, intro, actions, children }: PageHeaderProps) {
  const stacked = Boolean(eyebrow || intro);
  return (
    <header className={`${styles.header} ${stacked ? styles.stacked : ''}`}>
      <div className={styles.heading}>
        {eyebrow && <span className={styles.eyebrow} dir="auto">{eyebrow}</span>}
        <h1 className={styles.title} dir="auto">{title}</h1>
        {summary && <p className={styles.summary} dir="auto">{summary}</p>}
        {intro && <p className={styles.intro} dir="auto">{intro}</p>}
      </div>
      {children}
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
