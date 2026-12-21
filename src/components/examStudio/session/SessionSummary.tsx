/** The end of a session: the score, what the student marked, and at most one suggestion. */
import { useState } from 'react';
import type { ExamBankQuestion, TrackingLevel } from '@core/shared/examBank';
import type { AttemptResult } from '@core/shared/reviewSchedule';
import { QuestionContent } from '../shared/QuestionContent';
import type { MarkPatch } from '@core/shared/examBank';
import { resultOf, type RunAnswer } from '../shared/runModel';
import { statusOf } from '../shared/sessionModel';
import { useStudyText, type StudyText, type StudyTextKey } from '../shared/studyLabels';
import { Button } from '@components/designNext/ui/Button';
import css from '../shared/session.module.css';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

export interface KeptMark {
  slug: string;
  questionId: string;
  patch: MarkPatch;
}

export interface SummaryEntry {
  position: number;
  slug: string;
  question: ExamBankQuestion;
  answer: RunAnswer;
  marks?: MarkPatch;
}

export interface SessionSummaryProps {
  mock: boolean;
  tracking: TrackingLevel;
  entries: SummaryEntry[];
  onGrade: (position: number, result: AttemptResult) => void;
  onMark: (position: number, patch: MarkPatch) => void;
  onKeepMarks: (marks: KeptMark[]) => Promise<void>;
  onOpenRedo: () => void;
  onBack: () => void;
}

const GRADE_BUTTONS: ReadonlyArray<{ value: AttemptResult; text: StudyTextKey }> = [
  { value: 'correct', text: 'runRight' }, { value: 'partly', text: 'runPartly' }, { value: 'wrong', text: 'runWrong' },
];
const MARKED_PARTS: ReadonlyArray<{ text: StudyTextKey; has: (marks: MarkPatch) => boolean }> = [
  { text: 'topicSuperHard', has: (marks) => marks.difficulty === 'superHard' },
  { text: 'sumHard', has: (marks) => marks.difficulty === 'hard' },
  { text: 'sumRedo', has: (marks) => marks.status === 'redo' },
  { text: 'topicNotSure', has: (marks) => marks.status === 'notSure' },
];

type KeepState = 'ask' | 'saving' | 'kept' | 'discarded' | 'failed';


// The sentence names only the marks that ask for more work; any other mark is still counted.
function markedSentence(t: StudyText, entries: SummaryEntry[], keptCount: number): string {
  const parts = MARKED_PARTS
    .map(({ text, has }) => ({ text, count: entries.filter((entry) => entry.marks && has(entry.marks)).length }))
    .filter((part) => part.count > 0)
    .map((part) => t(part.text, { count: part.count }));
  if (parts.length > 0) return t('sumMarked', { parts: parts.join(', ') });
  return keptCount > 0 ? t('sumMarkedCount', { count: keptCount }) : t('sumMarkedNothing');
}

// A mock exam grades open answers at the end, by hand, where there is a model answer to compare with.
function ungradedOpen(entries: SummaryEntry[], mock: boolean): SummaryEntry[] {
  if (!mock) return [];
  return entries.filter((entry) => entry.question.type === 'openEnded' && entry.question.solution !== null && entry.answer.verdict === undefined);
}

// Don't track only: offers to keep the marks set during the run.
function KeepMarksBanner({ kept, onKeepMarks }: { kept: KeptMark[]; onKeepMarks: (marks: KeptMark[]) => Promise<void> }) {
  const t = useStudyText();
  const [keep, setKeep] = useState<KeepState>('ask');
  const keepMarks = () => {
    setKeep('saving');
    onKeepMarks(kept).then(() => setKeep('kept'), (error: unknown) => {
      examsLog.warn('Keeping the session marks failed', undefined, error);
      setKeep('failed');
    });
  };
  if (keep === 'kept' || keep === 'discarded') {
    return <p className={css.muted} role="status">{t(keep === 'kept' ? 'sumKept' : 'sumDiscarded')}</p>;
  }
  return (
    <div className={css.banner}>
      <p>{keep === 'failed' ? t('sumKeepFailed') : t('sumKeep', { count: kept.length })}</p>
      <Button onClick={() => setKeep('discarded')}>{t('sumDiscard')}</Button>
      <Button variant="primary" disabled={keep === 'saving'} onClick={keepMarks}>{t('sumKeepDo')}</Button>
    </div>
  );
}

// Offers to put the questions answered wrong on the redo list.
function AddWrongBanner({ wrong, onMark }: { wrong: SummaryEntry[]; onMark: (position: number, patch: MarkPatch) => void }) {
  const t = useStudyText();
  const [wrongState, setWrongState] = useState<'ask' | 'added' | 'dismissed'>('ask');
  const addWrong = () => {
    for (const entry of wrong) onMark(entry.position, { status: 'redo' });
    setWrongState('added');
  };
  if (wrongState === 'added') return <p className={css.muted} role="status">{t('sumAdded')}</p>;
  if (wrongState !== 'ask' || wrong.length === 0) return null;
  return (
    <div className={css.banner}>
      <p>{t('sumAddWrong', { count: wrong.length })}</p>
      <Button onClick={() => setWrongState('dismissed')}>{t('sumNotNow')}</Button>
      <Button variant="primary" onClick={addWrong}>{t('sumAdd')}</Button>
    </div>
  );
}

function GradeOpenList({ toGrade, onGrade }: { toGrade: SummaryEntry[]; onGrade: (position: number, result: AttemptResult) => void }) {
  const t = useStudyText();
  const labels = { code: t('studyContentCode'), figure: t('studyContentFigure') };
  if (toGrade.length === 0) return null;
  return (
    <>
      <hr className={css.divider} />
      <b>{t('sumGradeOpen')}</b>
      {toGrade.map((entry) => (
        <div key={entry.position} className={css.feedback}>
          <div dir="auto"><QuestionContent text={entry.question.text} labels={labels} /></div>
          <span className={css.label}>{t('runYourAnswer')}</span>
          <p dir="auto" className={css.written}>{entry.answer.text.trim() || t('sumEmptyAnswer')}</p>
          <span className={css.label}>{t('runModelAnswer')}</span>
          <QuestionContent text={entry.question.solution?.idealAnswer ?? ''} figures={entry.question.answerFigures} labels={labels} />
          <div className={css.row}>
            {GRADE_BUTTONS.map(({ value, text }) => (
              <Button key={value} onClick={() => onGrade(entry.position, value)}>{t(text)}</Button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

export function SessionSummary({ mock, tracking, entries, onGrade, onMark, onKeepMarks, onOpenRedo, onBack }: SessionSummaryProps) {
  const t = useStudyText();
  const results = entries.map((entry) => resultOf(entry.question, entry.answer));
  const graded = results.filter((result) => result !== undefined).length;
  const right = results.filter((result) => result === 'correct').length;
  const wrong = entries.filter((entry, at) => results[at] === 'wrong' && statusOf(entry.question) !== 'redo');
  const kept: KeptMark[] = entries.flatMap((entry) => (entry.marks ? [{ slug: entry.slug, questionId: entry.question.id, patch: entry.marks }] : []));
  const title = t(mock ? 'sumMockDone' : 'sumDone');

  return (
    <section className={css.card} aria-label={title}>
      <h2 className={css.cardTitle}>{title}</h2>
      {graded > 0 && <p>{t('sumScore', { right, total: graded })}</p>}
      <p className={css.muted}>{markedSentence(t, entries, kept.length)}</p>
      {tracking === 'off' && kept.length > 0 && <KeepMarksBanner kept={kept} onKeepMarks={onKeepMarks} />}
      {tracking !== 'off' && <AddWrongBanner wrong={wrong} onMark={onMark} />}
      <GradeOpenList toGrade={ungradedOpen(entries, mock)} onGrade={onGrade} />
      <div className={css.row}>
        <Button variant="primary" onClick={onOpenRedo}>{t('sumOpenRedo')}</Button>
        <Button onClick={onBack}>{t('sumBack')}</Button>
      </div>
    </section>
  );
}
