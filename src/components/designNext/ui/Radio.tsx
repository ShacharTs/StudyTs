import type { InputHTMLAttributes } from 'react';
import styles from './Radio.module.css';

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'style' | 'type'> {
  /** Figma `Checked`. */
  checked: boolean;
}

/** A native radio button with the Figma look. Group several with the same `name`. Figma: 01.3 Atoms / Radio. */
export function Radio({ className, ...rest }: RadioProps) {
  return <input type="radio" className={[styles.radio, className].filter(Boolean).join(' ')} {...rest} />;
}
