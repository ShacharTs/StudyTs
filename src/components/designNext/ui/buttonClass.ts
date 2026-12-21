import styles from './Button.module.css';

// Figma Button `Style`, in lower case. Named `variant` here because `style` is the React inline-style prop.
export type ButtonVariant = 'accent' | 'primary' | 'secondary' | 'ghost' | 'danger';
// Figma Button `Size`.
export type ButtonSize = 'md' | 'sm';

// The Button classes, also for an element that must look like a Button but is not a <button> (a file-picker <label>).
export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', className?: string): string {
  return [styles.button, styles[variant], styles[size], className].filter(Boolean).join(' ');
}
