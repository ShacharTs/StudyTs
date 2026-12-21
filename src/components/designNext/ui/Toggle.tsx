import type { ButtonHTMLAttributes } from 'react';
import styles from './Toggle.module.css';

export interface ToggleProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style' | 'onChange' | 'children'> {
  /** Figma `On`. */
  on: boolean;
  onChange: (on: boolean) => void;
  /** Accessible name when no visible <label> points at the switch. */
  label?: string;
}

/** An on/off switch (role="switch"). Figma: 01.3 Atoms / Toggle. Focus and Disabled are CSS states. */
export function Toggle({ on, onChange, label, className, ...rest }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={[styles.toggle, className].filter(Boolean).join(' ')}
      onClick={() => onChange(!on)}
      {...rest}
    >
      <span className={styles.knob} aria-hidden="true" />
    </button>
  );
}
