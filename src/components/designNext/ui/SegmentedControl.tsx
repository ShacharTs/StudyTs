import { useRef, type KeyboardEvent } from 'react';
import styles from './SegmentedControl.module.css';

interface SegmentedControlProps<T extends string> {
  ariaLabel: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}

// Where an arrow, Home or End key moves focus; null for any other key. In a right-to-left page the arrows swap sides.
function targetIndex(key: string, index: number, last: number, rtl: boolean): number | null {
  const next = Math.min(last, index + 1);
  const previous = Math.max(0, index - 1);
  if (key === 'ArrowRight') return rtl ? previous : next;
  if (key === 'ArrowLeft') return rtl ? next : previous;
  if (key === 'Home') return 0;
  return key === 'End' ? last : null;
}

/** One choice out of a few, all visible. Arrow keys move focus; Enter or Space selects (native button). */
export function SegmentedControl<T extends string>({ ariaLabel, value, options, onChange }: SegmentedControlProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const rtl = (event.currentTarget.closest('[dir]') as HTMLElement | null)?.dir === 'rtl';
    const last = options.length - 1;
    const target = targetIndex(event.key, index, last, rtl);
    if (target === null) return;
    event.preventDefault();
    refs.current[target]?.focus();
  };

  return (
    <div className={styles.seg} role="group" aria-label={ariaLabel}>
      {options.map((option, index) => (
        <button
          key={option.value}
          type="button"
          ref={(el) => { refs.current[index] = el; }}
          className={styles.button}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
