import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import styles from './ResumeCard.module.css';

export interface ResumeCardProps {
  label: string;
  title: string;
  detail?: string | null;
  /** The icon inside the 32px tinted glyph (Figma IconTile md). */
  glyph: ReactNode;
  /** Figma `Tone=Warn`: something waits for you (AI answers to check, questions to review). */
  warn?: boolean;
  onClick?: () => void;
}

/** "Pick up where you left off" tile. Figma: 01.7 Course & Lobby / ResumeCard (Tone Default | Warn). */
export function ResumeCard({ label, title, detail, glyph, warn = false, onClick }: ResumeCardProps) {
  return (
    <button type="button" className={`${styles.card} ${warn ? styles.warn : ''}`} onClick={onClick} disabled={!onClick}>
      <span className={styles.glyph} aria-hidden="true">{glyph}</span>
      <span className={styles.text}>
        <span className={styles.label}>{label}</span>
        <span className={styles.title} dir="auto">{title}</span>
        {detail && <span className={styles.detail} dir="auto">{detail}</span>}
      </span>
      <ChevronRight className={styles.chevron} aria-hidden="true" />
    </button>
  );
}
