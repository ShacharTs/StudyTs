import type React from 'react';
import { useMemo, useState } from 'react';
import { Search, type LucideIcon } from 'lucide-react';
import { GroupLabel } from '../designNext/ui';
import styles from './SettingsNav.module.css';

interface SettingsNavItem<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
}

export interface SettingsNavGroup<T extends string> {
  label: string;
  items: SettingsNavItem<T>[];
}

interface SettingsNavProps<T extends string> {
  title: string;
  filterPlaceholder: string;
  noMatch: string;
  groups: SettingsNavGroup<T>[];
  active: T;
  onSelect: (id: T) => void;
  /** Version line and the shut-down control. */
  footer?: React.ReactNode;
}

/** Settings sidebar: title, filter, grouped categories, footer. Figma: 01.6 Shell / SettingsNav. */
export function SettingsNav<T extends string>({ title, filterPlaceholder, noMatch, groups, active, onSelect, footer }: SettingsNavProps<T>) {
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((group) => ({ ...group, items: group.items.filter((item) => item.label.toLowerCase().includes(q)) }))
      .filter((group) => group.items.length > 0);
  }, [groups, query]);

  return (
    <nav className={styles.nav} aria-label={title}>
      <div className={styles.top}>
        <h2 className={styles.title} id="app-settings-title">{title}</h2>
        <label className={styles.filter}>
          <Search className={styles.filterIcon} aria-hidden="true" />
          <input
            type="search"
            className={styles.filterInput}
            placeholder={filterPlaceholder}
            aria-label={filterPlaceholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {shown.length === 0 && <p className={styles.empty}>{noMatch}</p>}
        {shown.map((group) => (
          <div key={group.label} className={styles.group}>
            <div className={styles.groupLabel}><GroupLabel>{group.label}</GroupLabel></div>
            {group.items.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={styles.item}
                aria-current={id === active ? 'page' : undefined}
                onClick={() => onSelect(id)}
              >
                <Icon className={styles.icon} aria-hidden="true" />
                <span className={styles.label}>{label}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </nav>
  );
}
