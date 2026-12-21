/** Stats for nerds: counts only, closed until asked for. It shows what is stored, and nothing is estimated. */
import { useId, useState } from 'react';
import type { TrackingLevel } from '@core/shared/examBank';
import { markCounts } from '../shared/sessionModel';
import type { StudyItem } from '../shared/studyModel';
import { useStudyText, type StudyTextKey } from '../shared/studyLabels';
import css from '../shared/session.module.css';

type Rows = ReadonlyArray<[label: string, count: number]>;

function Group({ title, rows, note }: { title: string; rows: Rows; note?: string }) {
  return (
    <div role="group" aria-label={title} className={css.statGroup}>
      <h4 className={css.label}>{title}</h4>
      {note ? <p className={css.muted}>{note}</p> : (
        <dl className={css.stats}>
          {rows.map(([label, count]) => (
            <div key={label}>
              <dt dir="auto">{label}</dt>
              <dd>{count}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

// A total of correct answers is not stored: attempts also hold "Partly". So the last result of each question is counted.
function answerRows(items: StudyItem[]): ReadonlyArray<[StudyTextKey, number]> {
  const records = items.flatMap(({ question }) => (question.learning && question.learning.attempts > 0 ? [question.learning] : []));
  const total = (read: (index: number) => number) => records.reduce((sum, _, index) => sum + read(index), 0);
  return [
    ['statAnswered', records.length],
    ['statLastRight', records.filter((record) => record.lastResult === 'correct').length],
    ['statLastWrong', records.filter((record) => record.lastResult === 'wrong').length],
    ['statAttempts', total((index) => records[index].attempts)],
    ['statWrongAttempts', total((index) => records[index].wrongCount ?? 0)],
  ];
}

function StatsBody({ items, tracking }: { items: StudyItem[]; tracking: TrackingLevel }) {
  const t = useStudyText();
  const counts = markCounts(items, 'marks', new Date());
  const named = (rows: ReadonlyArray<[StudyTextKey, number]>): Rows => rows.map(([key, count]) => [t(key), count]);
  const choices = items.filter(({ question }) => question.type === 'multipleChoice').length;
  const rated = counts.easy + counts.medium + counts.hard + counts.superHard;
  const bySource = new Map<string, number>();
  for (const { bankFilename } of items) bySource.set(bankFilename, (bySource.get(bankFilename) ?? 0) + 1);

  return (
    <div className={css.statGroups}>
      <Group title={t('statQuestions')} rows={named([['statTotal', items.length], ['runChoice', choices], ['runOpen', items.length - choices], ['studyNoKey', counts.noKey]])} />
      <Group
        title={t('statAnswers')}
        rows={named(answerRows(items))}
        note={tracking === 'full' ? undefined : t('statNeedsFull')}
      />
      <Group title={t('countsLabel')} rows={named([['markRedo', counts.redo], ['markNotSure', counts.notSure], ['markGotIt', counts.gotIt], ['markStarred', counts.starred]])} />
      <Group
        title={t('markGroupDifficulty')}
        rows={named([['markEasy', counts.easy], ['markMedium', counts.medium], ['markHard', counts.hard], ['markSuperHard', counts.superHard], ['statNotRated', items.length - rated]])}
      />
      <Group title={t('statSources')} rows={[...bySource]} />
    </div>
  );
}

export function StatsForNerds({ items, tracking }: { items: StudyItem[]; tracking: TrackingLevel }) {
  const t = useStudyText();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className={css.stack}>
      <div className={css.row}>
        <button type="button" className={css.ghost} aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(!open)}>
          {t('statTitle')}
        </button>
      </div>
      {open && (
        <section id={panelId} className={css.card} aria-label={t('statTitle')}>
          <StatsBody items={items} tracking={tracking} />
        </section>
      )}
    </div>
  );
}
