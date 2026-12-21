/** Marks or deletes every selected question at once. It sticks to the top, so it stays in reach while rows are picked. */
import type { ExamBankQuestion, MarkPatch } from '@core/shared/examBank';
import { InlineDelete } from '../shared/InlineDelete';
import { MarkChips } from '../shared/MarkChips';
import { statusOf } from '../shared/sessionModel';
import type { StudyItem } from '../shared/studyModel';
import { fill } from '../shared/studyModel';
import { useStudyText } from '../shared/studyLabels';
import css from '../shared/session.module.css';

export interface BulkBarProps {
  // Never empty: the bank shows the bar only while something is selected.
  items: StudyItem[];
  onMark: (items: StudyItem[], patch: MarkPatch) => void;
  onDelete: (items: StudyItem[]) => void;
  onClear: () => void;
}

// The marks all of them have. A chip is pressed only for these, so pressing it clears them all, and any other sets them all.
function sharedMarks(items: StudyItem[]): Pick<ExamBankQuestion, 'marks' | 'learning'> {
  const common = <T,>(read: (question: ExamBankQuestion) => T): T | undefined => {
    const first = read(items[0].question);
    return items.every((item) => read(item.question) === first) ? first : undefined;
  };
  const status = common(statusOf);
  return {
    marks: {
      difficulty: common((question) => question.marks?.difficulty),
      starred: common((question) => question.marks?.starred === true),
      status: status === 'redo' ? undefined : status ?? undefined,
    },
    learning: { attempts: 0, lastResult: null, flagged: status === 'redo' },
  };
}

export function BulkBar({ items, onMark, onDelete, onClear }: BulkBarProps) {
  const t = useStudyText();
  const count = items.length;
  return (
    <section className={css.bulkBar} aria-label={t('bulkRegion')}>
      <div className={css.row}>
        <b>{fill(t('bulkSelected'), { count })}</b>
        <button type="button" className={css.ghost} onClick={onClear}>{t('bulkClear')}</button>
      </div>
      <MarkChips question={sharedMarks(items)} onMark={(patch) => onMark(items, patch)} />
      <InlineDelete
        label={t('delete')}
        question={count === 1 ? t('deleteQuestionText') : fill(t('bulkDeleteText'), { count })}
        onConfirm={() => onDelete(items)}
      />
    </section>
  );
}
