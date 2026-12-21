import { useCallback, useMemo, useState, type KeyboardEvent } from 'react';
import { Search } from 'lucide-react';
import { CourseRegistryContext, useCourseRegistry } from '../../../core/courseRegistry/CourseRegistryContext';
import { readPref, writePref } from '@core/shared/prefs';
import { STORAGE_KEYS } from '@core/shared/storageKeys';
import { useLanguage } from '../../../i18n/languageContext';
import { HUB_TEXT } from '../../../i18n/dictionary';
import { SidebarNav, type SidebarNavProps } from '../../sidebar/SidebarNav';
import { filterCatalog } from './sidebarFilter';
import styles from './SidebarShell.module.css';

type WeekState = Record<string, boolean>;

function readAll(): Record<string, WeekState> {
  const raw = readPref(STORAGE_KEYS.sidebarExpandedWeeks);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, WeekState>) : {};
  } catch {
    // A corrupt value only loses which weeks were collapsed; start with every week open.
    return {};
  }
}

// Week open/closed state is remembered per course, because week keys repeat across courses.
function usePersistedWeeks(courseId: string): [WeekState, (weekKey: string) => void] {
  const [all, setAll] = useState<Record<string, WeekState>>(readAll);
  const toggle = useCallback(
    (weekKey: string) => {
      setAll((prev) => {
        const course = { ...(prev[courseId] ?? {}) };
        course[weekKey] = !(course[weekKey] ?? true);
        const next = { ...prev, [courseId]: course };
        writePref(STORAGE_KEYS.sidebarExpandedWeeks, JSON.stringify(next));
        return next;
      });
    },
    [courseId],
  );
  return [all[courseId] ?? {}, toggle];
}

type SidebarShellProps = Omit<SidebarNavProps, 'expandedWeeks' | 'onToggleWeek' | 'toolbar'>;

/** The SidebarNav tree plus a lecture filter on top and week state that survives a restart. Also used inside the rail's lectures flyout. */
export function SidebarShell(props: SidebarShellProps) {
  const { activeCourseId } = props;
  const registryContext = useCourseRegistry();
  const { val, resolveLocalized } = useLanguage();
  const [query, setQuery] = useState('');
  const [weeks, toggleWeek] = usePersistedWeeks(activeCourseId);

  const course = registryContext.registry[activeCourseId];
  const filteredCatalog = useMemo(() => (course ? filterCatalog(course.catalog, query, resolveLocalized) : {}), [course, query, resolveLocalized]);
  const registry = useMemo(
    () => (course && query.trim() ? { ...registryContext.registry, [course.id]: { ...course, catalog: filteredCatalog } } : registryContext.registry),
    [registryContext.registry, course, query, filteredCatalog],
  );
  // While filtering, every matching week is open so a hit is never hidden inside a collapsed week.
  const expandedWeeks = query.trim() ? Object.fromEntries(Object.keys(filteredCatalog).map((key) => [key, true])) : weeks;

  const onFilterKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && query) {
      event.preventDefault();
      setQuery('');
    }
  };

  const filter = (
    <label className={styles.filter}>
      <Search size={13} aria-hidden="true" />
      <input
        type="search"
        className={styles.input}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onFilterKeyDown}
        aria-label={val(HUB_TEXT.sidebarFilter)}
        placeholder={val(HUB_TEXT.sidebarFilter)}
        dir="auto"
      />
    </label>
  );

  return (
    <CourseRegistryContext.Provider value={{ ...registryContext, registry }}>
      <SidebarNav {...props} expandedWeeks={expandedWeeks} onToggleWeek={toggleWeek} toolbar={filter} />
    </CourseRegistryContext.Provider>
  );
}
