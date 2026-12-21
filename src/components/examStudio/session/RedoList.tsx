/** The Redo list: what is marked Must redo and Not sure, hardest first, each list ready to practice. */
import { useId, useMemo } from 'react';
import { QuestionContent } from '../shared/QuestionContent';
import { MarkBadges } from '../shared/MarkChips';
import type { MarkPatch } from '@core/shared/examBank';
import { pickSession } from '../shared/sessionModel';
import { itemKey, type StudyItem } from '../shared/studyModel';
import { useStudyText, type StudyTextKey } from '../shared/studyLabels';
import { Button } from '@components/designNext/ui/Button';
import css from '../shared/session.module.css';

export type RedoListType = 'redo' | 'notSure';

export interface RedoListProps {
  items: StudyItem[];
  onStart: (type: RedoListType) => void;
  onMark: (item: StudyItem, patch: MarkPatch) => void;
  // Opens the question to read it, see its answer or change its marks.
  onOpen?: (item: StudyItem) => void;
}

const BLOCKS: ReadonlyArray<{ type: RedoListType; title: StudyTextKey; empty: StudyTextKey }> = [
  { type: 'redo', title: 'markRedo', empty: 'redoEmpty' },
  { type: 'notSure', title: 'markNotSure', empty: 'notSureEmpty' },
];

export function RedoList({ items, onStart, onMark, onOpen }: RedoListProps) {
  const t = useStudyText();
  const baseId = useId();
  // These two lists take every marked question, so the count, tracking and seed play no part.
  const lists = useMemo(() => {
    const options = { count: items.length, tracking: 'marks' as const, showDueDates: false, now: new Date(), seed: 0 };
    return { redo: pickSession(items, 'redo', options), notSure: pickSession(items, 'notSure', options) };
  }, [items]);
  const labels = { code: t('studyContentCode'), figure: t('studyContentFigure') };

  return (
    <div className={css.twoUp}>
      {BLOCKS.map(({ type, title, empty }) => (
        <section key={type} className={css.card} aria-labelledby={`${baseId}-${type}`}>
          <div className={css.cardHead}>
            <h3 id={`${baseId}-${type}`} className={css.cardTitle}>{t(title)}</h3>
            <span className={css.badge} aria-hidden="true">{lists[type].length}</span>
            {lists[type].length > 0 && (
              <Button variant="primary" className={css.metaEnd} onClick={() => onStart(type)}>
                {t('practiceList')}
              </Button>
            )}
          </div>
          {lists[type].length === 0 ? <p className={css.muted}>{t(empty)}</p> : (
            <ul className={css.list}>
              {lists[type].map((item) => (
                <li key={itemKey(item)}>
                  <div>
                    <button type="button" className={css.rowButton} dir="auto" onClick={() => onOpen?.(item)}>
                      <QuestionContent text={item.question.text} inline labels={labels} />
                    </button>
                    <div className={css.row}>
                      <MarkBadges question={item.question} />
                    </div>
                  </div>
                  <Button onClick={() => onMark(item, { status: 'gotIt' })}>{t('gotItNow')}</Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
