import { forwardRef, type ReactNode, type SelectHTMLAttributes } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import styles from './Select.module.css';

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'style'> {
  /** Figma `Icon` (shown when `Show icon` is on). */
  icon?: LucideIcon;
  /** The `<option>` elements. Figma `Value` is the selected option's label. */
  children: ReactNode;
}

/** A native dropdown styled like the Figma Select. Figma: 01.3 Atoms / Select. Hover and Focus are CSS states. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ icon: Icon, className, children, ...rest }, ref) {
  return (
    <span className={[styles.wrap, Icon ? styles.withIcon : '', className].filter(Boolean).join(' ')}>
      {Icon && <Icon className={styles.lead} aria-hidden="true" />}
      <select ref={ref} className={styles.select} {...rest}>
        {children}
      </select>
      <ChevronDown className={styles.chevron} aria-hidden="true" />
    </span>
  );
});
