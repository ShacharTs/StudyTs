import { forwardRef, type InputHTMLAttributes } from 'react';
import styles from './TextField.module.css';

// Figma TextField `Font`, in lower case.
type TextFieldFont = 'sans' | 'mono';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'style'> {
  font?: TextFieldFont;
  /** Figma `State=Error`. Also sets aria-invalid. */
  invalid?: boolean;
}

/** A single-line text input. Figma: 01.3 Atoms / TextField (`Value` = value or placeholder). Focus and Disabled are CSS states. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { font = 'sans', invalid = false, type = 'text', className, ...rest },
  ref,
) {
  const classes = [styles.field, styles[font], className].filter(Boolean).join(' ');
  return <input ref={ref} type={type} className={classes} aria-invalid={invalid || undefined} dir="auto" {...rest} />;
});
