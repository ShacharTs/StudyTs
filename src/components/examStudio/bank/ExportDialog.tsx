/** Saves questions to a file. It says what is being saved and what a CSV cannot hold, before anything is written. */
import { fitsCsv, toQuestionsCsv, toQuestionsJson } from '@core/shared/examExport';
import type { ExamBankQuestionType } from '@core/shared/examBank';
import { AppDialog, AppDialogTitle } from '../../designNext/ui/AppDialog';
import { downloadTextFile } from '../../visualAuthoring/visualSpecFileTransfer';
import { fill, type StudyItem } from '../shared/studyModel';
import { useStudyText, type StudyTextKey } from '../shared/studyLabels';
import { Button } from '@components/designNext/ui/Button';
import css from '../shared/session.module.css';

export interface ExportDialogProps {
  items: StudyItem[];
  // True when these are the ticked rows, false when they are everything the filters show.
  selected: boolean;
  onClose: () => void;
}

const CSV: ReadonlyArray<{ type: ExamBankQuestionType; text: StudyTextKey; file: string }> = [
  { type: 'multipleChoice', text: 'exportCsvChoice', file: 'study-questions-multiple-choice.csv' },
  { type: 'openEnded', text: 'exportCsvOpen', file: 'study-questions-open.csv' },
];

function scopeText(selected: boolean, count: number): StudyTextKey {
  if (selected) return count === 1 ? 'exportSelectedOne' : 'exportSelectedMany';
  return count === 1 ? 'exportShownOne' : 'exportShownMany';
}

export function ExportDialog({ items, selected, onClose }: ExportDialogProps) {
  const t = useStudyText();
  const questions = items.map((item) => item.question);
  const count = questions.length;
  const jsonOnly = questions.filter((question) => !fitsCsv(question)).length;
  return (
    <AppDialog open onOpenChange={onClose} width={540} initialFocus="dialog">
      <div className={css.settings}>
        <AppDialogTitle className={css.cardTitle}>{t('exportTitle')}</AppDialogTitle>
        <p>{fill(t(scopeText(selected, count)), { count })}</p>
        {/* One button per file: a browser may block a second download started by the same press. */}
        <div className={css.row}>
          {CSV.map(({ type, text, file }) => {
            const ofType = questions.filter((question) => question.type === type && fitsCsv(question)).length;
            if (ofType === 0) return null;
            return (
              <Button key={type} onClick={() => downloadTextFile(file, toQuestionsCsv(questions, type))}>
                {fill(t(text), { count: ofType })}
              </Button>
            );
          })}
          <Button onClick={() => downloadTextFile('study-questions.json', toQuestionsJson(questions))}>
            {fill(t('exportJson'), { count })}
          </Button>
        </div>
        {jsonOnly > 0 && <p className={css.warnText}>{fill(t('exportJsonOnly'), { count: jsonOnly })}</p>}
        <p className={css.muted}>{t('exportCsvLeaves')}</p>
        <p className={css.muted}>{t('exportJsonLeaves')}</p>
        <div className={css.dialogFooter}>
          <Button variant="primary" onClick={onClose}>{t('exportClose')}</Button>
        </div>
      </div>
    </AppDialog>
  );
}
