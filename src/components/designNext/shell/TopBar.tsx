import React from 'react';
import { Search } from 'lucide-react';
import { useLanguage } from '../../../i18n/languageContext';
import { translateAppShell } from '../../../i18n/appShell/translateAppShell';
import { COMMON_TEXT } from '../../../i18n/dictionary';
import { KbdBadge } from '../ui/KbdBadge';
import styles from './TopBar.module.css';
import { isMac } from '@core/shared/keyboardTargets';

export interface TopBarProps {
  onOpenPalette?: () => void;
  onOpenSettings?: () => void;
  activeCourseId?: string;
  activeTopicId?: string;
  courseTitle?: string;
  weekTitle?: string;
  topicTitle?: string;
  onNavigateHome?: () => void;
  onNavigateCourse?: () => void;
  /** Settings is open: the trail reads Settings / <section> (Figma 04). */
  settingsTrail?: { title: string; section: string };
  /** A page outside the courses, such as the Studio: the trail reads Lobby / <page>. */
  pageTitle?: string;
}


interface Crumb {
  key: string;
  label: string;
  kind: 'link' | 'static' | 'current';
  onClick?: () => void;
  isPage?: boolean;
}

// The trail depends on where you are: lobby, a course page, or a topic (which also shows its week).
function buildTrail(props: TopBarProps, lobbyLabel: string): Crumb[] {
  const { activeCourseId, activeTopicId, courseTitle, weekTitle, topicTitle, onNavigateHome, onNavigateCourse, settingsTrail } = props;
  if (settingsTrail) {
    return [
      { key: 'settings', label: settingsTrail.title, kind: 'static' },
      { key: 'section', label: settingsTrail.section, kind: 'current' },
    ];
  }
  if (props.pageTitle) {
    return [
      { key: 'lobby', label: lobbyLabel, kind: 'link', onClick: onNavigateHome },
      { key: 'page', label: props.pageTitle, kind: 'current' },
    ];
  }
  const onLobby = activeTopicId === 'home' || !activeCourseId;
  const trail: Crumb[] = [{ key: 'lobby', label: lobbyLabel, kind: 'link', onClick: onNavigateHome, isPage: onLobby }];
  if (onLobby) return trail;
  const onCourse = activeTopicId === 'course-home';
  trail.push({ key: 'course', label: courseTitle || activeCourseId || '', kind: 'link', onClick: onNavigateCourse, isPage: onCourse });
  if (onCourse) return trail;
  if (weekTitle) trail.push({ key: 'week', label: weekTitle, kind: 'link', onClick: onNavigateCourse });
  if (topicTitle) trail.push({ key: 'topic', label: topicTitle, kind: 'current' });
  return trail;
}

function Crumbs(props: TopBarProps) {
  const { lang } = useLanguage();
  const trail = buildTrail(props, translateAppShell('breadcrumbs.lobby', lang));
  return (
    <nav className={styles.crumbs} aria-label={translateAppShell('breadcrumbs.label', lang)}>
      {trail.map((crumb, index) => (
        <React.Fragment key={crumb.key}>
          {index > 0 && <span className={styles.sep} aria-hidden="true">/</span>}
          {crumb.kind === 'link' && (
            <button type="button" className={styles.crumb} dir="auto" onClick={crumb.onClick} aria-current={crumb.isPage ? 'page' : undefined}>
              {crumb.label}
            </button>
          )}
          {crumb.kind === 'static' && <span className={styles.static} dir="auto">{crumb.label}</span>}
          {crumb.kind === 'current' && <span className={styles.current} dir="auto" aria-current="page">{crumb.label}</span>}
        </React.Fragment>
      ))}
    </nav>
  );
}

/** Left: where you are. Centre: search. Right: theme. Language and design swap live in Settings. */
export const TopBar: React.FC<TopBarProps> = (props) => {
  const { onOpenPalette } = props;
  const { val } = useLanguage();

  return (
    <header className={styles.bar} id="sticky-header">
      <div className={styles.left}>
        <Crumbs {...props} />
      </div>

      {onOpenPalette && (
        <button type="button" className={styles.search} onClick={onOpenPalette}>
          <Search size={13} aria-hidden="true" />
          <span dir="auto">{val(COMMON_TEXT.search)}</span>
          <KbdBadge>{isMac() ? '⌘ K' : 'Ctrl K'}</KbdBadge>
        </button>
      )}

      <div className={styles.right} />
    </header>
  );
};
