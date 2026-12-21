import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import styles from './Button.module.css';
import { buttonClass, type ButtonSize, type ButtonVariant } from './buttonClass';


export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Figma `Icon` (shown when `Show icon` is on). Use the same lucide icon the design shows. */
  icon?: LucideIcon;
  /** Figma `Label`. */
  children: ReactNode;
}

/**
 * The app's text button. Figma: 01.3 Atoms / Button.
 * `accent` (gradient) is for the single primary action on a screen; Hover, Focus and Disabled are CSS states, not props.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon: Icon, type = 'button', className, children, ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} className={buttonClass(variant, size, className)} {...rest}>
      {Icon && <Icon className={styles.icon} aria-hidden="true" />}
      <span className={styles.label}>{children}</span>
    </button>
  );
});
