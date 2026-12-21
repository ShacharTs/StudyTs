/** Figma: 01.9 Study & Exams / StudyBar. The four study views, then Add questions (the accent action), Trash in the bank and Settings. */
import type { ReactNode } from 'react';
import { Plus, Settings } from 'lucide-react';
import { Button } from '../designNext/ui';
import { useStudyText } from './shared/studyLabels';
import { VIEWS, type StudyViewKey } from './studyViews';
import seg from '../designNext/ui/SegmentedControl.module.css';
import ui from './shared/session.module.css';

interface StudyBarProps {
  view: StudyViewKey;
  redoCount: number;
  onView: (view: StudyViewKey) => void;
  onAdd: () => void;
  onSettings: () => void;
  // The trash button, shown in the Question bank.
  trash: ReactNode;
}

// The view switch, then adding and settings.
export function StudyBar({ view, redoCount, onView, onAdd, onSettings, trash }: StudyBarProps) {
  const t = useStudyText();
  return (
    <div className={ui.studyBar}>
      <div role="group" aria-label={t('viewsLabel')} className={seg.seg}>
        {VIEWS.map(({ key, text }) => (
          <button key={key} type="button" className={seg.button} aria-pressed={view === key} onClick={() => onView(key)}>
            {t(text)}
            {key === 'redo' && redoCount > 0 && <span className={ui.segmentCount}> {redoCount}</span>}
          </button>
        ))}
      </div>
      <div className={ui.studyBarEnd}>
        <Button variant="accent" size="sm" icon={Plus} onClick={onAdd}>{t('shellAdd')}</Button>
        {view === 'bank' && trash}
        <Button variant="ghost" size="sm" icon={Settings} onClick={onSettings}>{t('shellSettings')}</Button>
      </div>
    </div>
  );
}
