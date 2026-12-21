import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, CircleX } from 'lucide-react';
import styles from './Banner.module.css';

/** Same names as the Figma Banner `Tone` variant, in lower case. */
export type BannerTone = 'info' | 'success' | 'warning' | 'danger';

interface BannerProps {
  tone: BannerTone;
  /** Figma `Message`. */
  children: ReactNode;
  /** Figma `Show action` / `Show secondary`: pass the buttons here (usually `<Button style="ghost" size="sm">`). */
  actions?: ReactNode;
  /** An error the user must notice now (a refused edit): announced at once as role="alert" instead of a polite status. */
  alert?: boolean;
}

const ICONS = { info: CircleAlert, success: CircleCheck, warning: CircleAlert, danger: CircleX } as const;

/** A message that needs a decision, with the actions beside it. Shown only while the condition holds. Figma: 01.4 Molecules / Banner. */
export function Banner({ tone, children, actions, alert = false }: BannerProps) {
  const Icon = ICONS[tone];
  return (
    <div className={`${styles.banner} ${styles[tone]}`} role={alert ? 'alert' : 'status'}>
      <Icon className={styles.icon} size={16} aria-hidden="true" />
      <span className={styles.message} dir="auto">{children}</span>
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}
