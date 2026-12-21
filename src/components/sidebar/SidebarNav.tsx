/**
 * SidebarNav component.
 * Collapsible sidebar drawer rendering course tree navigation and active topic selection.
 * Implements Nocturne design system with full theme support.
 * Per-week rendering lives in SidebarWeekSection.tsx; per-topic rows in SidebarNavItem.tsx.
 */

import { cssVariables } from '@core/theme/cssVariables';
import React, { type ReactNode } from 'react';
import { useCourseRegistry } from '../../core/courseRegistry/CourseRegistryContext';
import { useLanguage } from '../../i18n/languageContext';
import { isRtl as checkIsRtl } from '../../i18n/localizedValue';
import { HUB_TEXT } from '../../i18n/dictionary';
import { SidebarWeekSection } from './SidebarWeekSection';
import { onActivateKey } from '../ui/keyboardActivation';
import styles from './Sidebar.module.css';
import type { CourseDefinitionAPI } from '../../core/courseDataLoader';
import { Home, type LucideIcon } from 'lucide-react';

function HubLink({ active, isRtl, label, onSelect, icon: Icon = Home }: { active: boolean; isRtl: boolean; label: string; onSelect: () => void; icon?: LucideIcon }) {
  return (
  <div
    className={`nvi ${styles.row} ${styles.hub} ${active ? `${styles.active} active-nav` : ''} ${active && isRtl ? styles.rtl : ''}`}
    onClick={onSelect}
  >
    <Icon size={15} color={active ? 'var(--ac)' : 'var(--text-4, #5c5c64)'} />
    <span>{label}</span>
  </div>
  );
}

function CourseRow({ course: c, isActive, isRtl, title, onSelect }: { course: CourseDefinitionAPI; isActive: boolean; isRtl: boolean; title: string; onSelect: (courseId: string) => void }) {
  return (
    <div
      key={c.id}
      className={`nvi ${styles.row} ${styles.course} ${isActive ? `${styles.active} active-nav` : ''} ${isActive && isRtl ? styles.rtl : ''}`}
      onClick={() => onSelect(c.id)}
      role="button"
      tabIndex={0}
      onKeyDown={onActivateKey(() => onSelect(c.id))}
    >
      {/* c.color is a 15% tint meant for card backgrounds, which made the dot almost invisible; the accent is solid. */}
      <span className={styles.dot} style={cssVariables({ '--dot': c.accent || c.color || 'var(--ac)' })} />
      <span className={styles.ellipsis}>{title}</span>
    </div>
  );
}

export interface SidebarNavProps {
  isSidebarOpen: boolean;
  expandedWeeks: Record<string, boolean>;
  activeTopicId: string;
  activeCourseId: string;
  onToggleWeek: (weekKey: string) => void;
  onSelectTopic: (topicId: string) => void;
  onSelectCourse: (courseId: string) => void;
  // The app rail already carries Courses hub, so the main window omits that row.
  hideHubLinks?: boolean;
  // Optional content above the links; SidebarShell puts its lecture filter here.
  toolbar?: ReactNode;
}

const asideClass = (isOpen: boolean): string => `sidebar ${styles.aside} ${isOpen ? styles.open : ''} ${isOpen ? '' : 'collapsed'}`;

function HubLinks({ activeTopicId, isRtl, onSelectTopic }: { activeTopicId: string; isRtl: boolean; onSelectTopic: (id: string) => void; }) {
  const { val } = useLanguage();
  return (
    <>
      <HubLink active={activeTopicId === 'home'} isRtl={isRtl} label={val(HUB_TEXT.coursesHub)} onSelect={() => onSelectTopic('home')} />
    </>
  );
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  isSidebarOpen,
  expandedWeeks,
  activeTopicId,
  activeCourseId,
  onToggleWeek,
  onSelectTopic,
  onSelectCourse,
  hideHubLinks = false,
  toolbar,
}) => {
  const { val, resolveLocalized, lang } = useLanguage();
  const isRtl = checkIsRtl(lang);
  const { registry } = useCourseRegistry();
  const currentCourse = registry[activeCourseId];
  const courseCatalog = currentCourse?.catalog ?? {};

  return (
    <aside
      className={asideClass(isSidebarOpen)}
      id="sidebar-nav"
      data-sidebar-look="next"
    >
      <div className={styles.inner}>
        {toolbar}
        {!hideHubLinks && <HubLinks activeTopicId={activeTopicId} isRtl={isRtl} onSelectTopic={onSelectTopic} />}

        <div className={styles.sectionLabel}>
          {val(HUB_TEXT.sidebarCourses)}
        </div>

        {/* Course List */}
        <div className={styles.courseList}>
          {Object.values(registry).map((c) => {
            const isActive = activeTopicId !== 'home' && activeCourseId === c.id;
            return <CourseRow key={c.id} course={c} isActive={isActive} isRtl={isRtl} title={resolveLocalized(c.title)} onSelect={onSelectCourse} />;
          })}
        </div>

        {activeTopicId !== 'home' && (
          <>
            {/* Fading Divider */}
            <div className={styles.divider} />

            {/* Week Sections */}
            <div className={styles.weeks}>
              {Object.entries(courseCatalog).map(([weekKey, weekData]) => (
                <SidebarWeekSection
                  key={weekKey}
                  weekTitle={resolveLocalized(weekData.title)}
                  lectures={weekData.lectures}
                  practice={weekData.practice}
                  isExpanded={expandedWeeks[weekKey] ?? true}
                  isRtl={isRtl}
                  activeTopicId={activeTopicId}
                  onToggle={() => onToggleWeek(weekKey)}
                  onSelectTopic={onSelectTopic}
                  resolveLocalized={resolveLocalized}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
