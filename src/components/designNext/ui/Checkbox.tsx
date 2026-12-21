import { useEffect, useRef, type InputHTMLAttributes } from 'react';
import { Check, Minus } from 'lucide-react';
import styles from './Checkbox.module.css';

// Figma Checkbox `Value`, in lower case.
type CheckboxValue = 'off' | 'on' | 'mixed';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'style' | 'type' | 'value' | 'checked' | 'onChange'> {
  value: CheckboxValue;
  /** Called with the new checked state. A mixed box becomes checked. */
  onChange: (checked: boolean) => void;
}

/** A native checkbox with the Figma look, including the mixed (indeterminate) state. Figma: 01.3 Atoms / Checkbox. */
export function Checkbox({ value, onChange, className, ...rest }: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = value === 'mixed';
  }, [value]);
  const Mark = value === 'mixed' ? Minus : Check;
  return (
    <span className={[styles.wrap, className].filter(Boolean).join(' ')}>
      <input
        ref={ref}
        type="checkbox"
        className={styles.box}
        checked={value === 'on'}
        onChange={(event) => onChange(event.currentTarget.checked)}
        {...rest}
      />
      {value !== 'off' && <Mark className={styles.mark} aria-hidden="true" />}
    </span>
  );
}
