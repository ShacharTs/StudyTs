import { useEffect, useMemo, useState } from 'react';
import { Command } from 'cmdk';
import { useCourseRegistry } from '../../../core/courseRegistry/CourseRegistryContext';
import { readVisits } from '@core/shared/visitHistory';
import { useLanguage } from '../../../i18n/languageContext';
import { HUB_TEXT } from '../../../i18n/dictionary';
import { AppDialog } from '../ui/AppDialog';
import { KbdBadge } from '../ui/KbdBadge';
import { buildPaletteItems, rankItems, type PaletteAction, type PaletteGroup, type PaletteItem } from './paletteModel';
import { closePalette, openPalette, togglePalette, usePaletteOpen } from './paletteStore';
import styles from './CommandPalette.module.css';

interface CommandPaletteProps {
  onOpenTopic: (courseId: string, topicId: string) => void;
  onOpenCourse: (courseId: string) => void;
  actions: PaletteAction[];
}

const GROUPS: PaletteGroup[] = ['courses', 'topics', 'actions'];

function usePaletteHotkey(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        togglePalette();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}

function PaletteBody({ onOpenTopic, onOpenCourse, actions }: CommandPaletteProps) {
  const { registry } = useCourseRegistry();
  const { val, resolveLocalized } = useLanguage();
  const [query, setQuery] = useState('');
  const visits = useMemo(() => readVisits(), []);
  const items = useMemo(
    () => buildPaletteItems({ registry, localize: resolveLocalized, visits, openTopic: onOpenTopic, openCourse: onOpenCourse, actions }),
    [registry, resolveLocalized, visits, onOpenTopic, onOpenCourse, actions],
  );
  const ranked = useMemo(() => rankItems(items, query, visits), [items, query, visits]);
  const headings: Record<PaletteGroup, string> = {
    courses: val(HUB_TEXT.sidebarCourses),
    topics: val(HUB_TEXT.paletteTopics),
    actions: val(HUB_TEXT.paletteActions),
  };

  const choose = (item: PaletteItem) => {
    closePalette();
    item.run();
  };

  // Recent topics lead the empty query, so they are listed in rank order inside one flat list when there is no query.
  const sections: Array<{ key: string; heading: string; entries: PaletteItem[] }> = query.trim()
    ? GROUPS.map((group) => ({ key: group, heading: headings[group], entries: ranked.filter((item) => item.group === group) })).filter((s) => s.entries.length > 0)
    : [{ key: 'all', heading: '', entries: ranked }];

  return (
    <Command shouldFilter={false} loop label={val(HUB_TEXT.paletteTitle)} className={styles.root}>
      <Command.Input value={query} onValueChange={setQuery} placeholder={val(HUB_TEXT.paletteDescription)} className={styles.input} dir="auto" />
      <Command.List className={styles.list}>
        <Command.Empty className={styles.empty}>{val(HUB_TEXT.paletteEmpty)}</Command.Empty>
        {sections.map((section) => (
          <Command.Group key={section.key} heading={section.heading || undefined} className={styles.group}>
            {section.entries.map((item) => (
              <Command.Item key={item.id} value={item.id} onSelect={() => choose(item)} className={styles.item}>
                {item.number && <span className={styles.number}>{item.number}</span>}
                <span className={styles.label} dir="auto">{item.label}</span>
                {item.hint && <span className={styles.hint} dir="auto">{item.hint}</span>}
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
      <div className={styles.footer}>
        <span><KbdBadge>↑↓</KbdBadge></span>
        <span><KbdBadge>Enter</KbdBadge></span>
        <span><KbdBadge>Esc</KbdBadge></span>
      </div>
    </Command>
  );
}

/** Ctrl K or Cmd K anywhere: jump to a course or topic, or run one of the app's real actions. */
export function CommandPalette(props: CommandPaletteProps) {
  const { val } = useLanguage();
  const open = usePaletteOpen();
  usePaletteHotkey();
  return (
    <AppDialog
      variant="palette"
      open={open}
      onOpenChange={(next) => (next ? openPalette() : closePalette())}
      title={val(HUB_TEXT.paletteTitle)}
      description={val(HUB_TEXT.paletteDescription)}
    >
      {open && <PaletteBody {...props} />}
    </AppDialog>
  );
}
