import styles from './ProgressBar.module.css';

// Figma ProgressBar `Tone`, in lower case.
type ProgressTone = 'accent' | 'warning' | 'success';

interface ProgressBarProps {
  /** 0–1. Figma `Value` is this times 100. */
  value: number;
  tone?: ProgressTone;
  /** Accessible name; leave out when the bar only repeats text that is already visible. */
  label?: string;
}

/** A 4px progress rule on a native <progress>. Figma: 01.3 Atoms / ProgressBar. */
export function ProgressBar({ value, tone = 'accent', label }: ProgressBarProps) {
  const clamped = Math.min(1, Math.max(0, value));
  return (
    <progress
      className={`${styles.bar} ${styles[tone]}`}
      value={clamped}
      max={1}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
