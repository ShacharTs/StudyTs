import { forwardRef, type ButtonHTMLAttributes } from 'react';
import type { LucideIcon } from 'lucide-react';
import styles from './IconButton.module.css';

// Figma IconButton `Style`, in lower case.
type IconButtonVariant = 'ghost' | 'secondary';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style' | 'children'> {
  /** Figma `Icon`. */
  icon: LucideIcon;
  /** Accessible name, also shown as the tooltip. Required: the button has no visible text. */
  label: string;
  variant?: IconButtonVariant;
  /** Figma `State=Active`: a toggled-on tool or open panel. Sets aria-pressed. */
  active?: boolean;
}

/** A square 28px icon-only button. Figma: 01.3 Atoms / IconButton. Hover, Focus and Disabled are CSS states. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon: Icon, label, variant = 'ghost', active, type = 'button', className, ...rest },
  ref,
) {
  const classes = [styles.button, styles[variant], className].filter(Boolean).join(' ');
  return (
    <button ref={ref} type={type} className={classes} aria-label={label} title={label} aria-pressed={active} {...rest}>
      <Icon className={styles.icon} aria-hidden="true" />
    </button>
  );
});
