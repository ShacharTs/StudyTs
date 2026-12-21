/** Runs one session in a full-window focus view: one question at a time with the student's marks under it. Everything is saved as it happens, as far as the tracking level allows. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ExamBankQuestion, TrackingLevel } from '@core/shared/examBank';
import type { AttemptResult } from '@core/shared/reviewSchedule';
import { RunnerTimer } from '../../designNext/study/RunnerTimer';
import { QuestionContent } from '../shared/QuestionContent';
import { MarkChips, QuestionDifficulty } from '../shared/MarkChips';
import { SessionSummary, type KeptMark } from './SessionSummary';
import { applyMarkPatch, toggleMark } from '../shared/markKeys';
import { runnerKeyAction, type RunnerKeyAction } from './runnerKeys';
import { RunnerAnswer } from './RunnerAnswer';
import type { MarkPatch } from '@core/shared/examBank';
import { NO_ANSWER, gradeMock, isQuestionDone, isTouched, resultOf, type RunAnswer } from '../shared/runModel';
import { useRunSaver } from './useRunSaver';
import { useStudyText, type StudyTextKey } from '../shared/studyLabels';
import { MOCK_SECONDS_PER_QUESTION } from './StudyOverview';
import type { StudyItem } from '../shared/studyModel';
import { Button, GroupLabel, KbdBadge, Pill, ProgressBar } from '../../designNext/ui';
import css from '../shared/session.module.css';

export interface SessionRunnerProps {
  items: StudyItem[];
  mock: boolean;
  tracking: TrackingLevel;
  // Shown in each question's header in place of the bank file name; falls back to it when the course has no title.
  courseTitle?: string;
  // An AI connection exists and the course takes answers from the app.
  aiGrading?: boolean;
  onExit: () => void;
  onOpenRedo: () => void;
  // Don't track only: the student asked to keep the marks, which also moves the course to Just my marks.
  onKeepMarks: (marks: KeptMark[]) => Promise<void>;
}


// Figma: the shortcut line under the card. The full list (difficulty keys too) is read out from the hidden hint.
function RunnerKeys({ open }: { open: boolean }) {
  const t = useStudyText();
  const keys: [string, StudyTextKey][] = [
    ...(open ? [] : [['1-4', 'runKeyAnswer'] as [string, StudyTextKey]]),
    ['Enter', open ? 'runKeyReveal' : 'runKeyCheck'], ['N', 'runKeyNext'], ['R', 'runKeyRedo'], ['U', 'runKeyNotSure'], ['Esc', 'runKeyLeave'],
  ];
  return (
    <>
      <p className={css.keys} aria-hidden="true">
        {keys.map(([key, text]) => <span key={key}><KbdBadge>{key}</KbdBadge> {t(text)}</span>)}
      </p>
      <p className={css.srOnly}>{t('runKeysHint')}</p>
    </>
  );
}

interface RunQuestionLayoutProps {
  open: boolean;
  label: string;
  head: ReactNode;
  text: ReactNode;
  answer: ReactNode;
  marksLabel: string;
  marks: ReactNode;
}

// Figma QuestionCard: a multiple-choice question keeps options and marks in its card; an open one has the
// answer box and the grading card under the card, then the marks in their own card.
function RunQuestionLayout({ open, label, head, text, answer, marksLabel, marks }: RunQuestionLayoutProps) {
  const marksPart = (
    <>
      <GroupLabel>{marksLabel}</GroupLabel>
      {marks}
    </>
  );
  const card = (
    <article className={css.card} aria-label={label}>
      {head}
      <div className={css.questionText} dir="auto">{text}</div>
      {!open && answer}
      {!open && <hr className={css.divider} />}
      {!open && marksPart}
    </article>
  );
  if (!open) return card;
  return (
    <>
      {card}
      {answer}
      <section className={css.card} aria-label={marksLabel}>{marksPart}</section>
    </>
  );
}

function RunHead({ open, tracking, title, question }: { open: boolean; tracking: TrackingLevel; title: string; question: ExamBankQuestion }) {
  const t = useStudyText();
  return (
    <div className={css.row}>
      <Pill tone="neutral">{t(open ? 'runOpen' : 'runChoice')}</Pill>
      {tracking === 'off' && <Pill tone="warning">{t('runNotTracked')}</Pill>}
      <span className={css.runMeta} dir="auto">{[title, question.topic].filter(Boolean).join(' · ')}</span>
      <span className={css.metaEnd}><QuestionDifficulty question={question} /></span>
    </div>
  );
}

// The view covers the page, so keyboard and screen reader must not reach what is behind it.
function useInertBehind(view: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const node = view.current;
    const opener = document.activeElement as HTMLElement | null;
    const behind = [...document.body.children].filter((child) => child !== node && !child.hasAttribute('inert'));
    behind.forEach((child) => child.setAttribute('inert', ''));
    node?.focus();
    return () => {
      behind.forEach((child) => child.removeAttribute('inert'));
      opener?.focus();
    };
  }, [view]);
}

export function SessionRunner({ items, mock, tracking, courseTitle, aiGrading = false, onExit, onOpenRedo, onKeepMarks }: SessionRunnerProps) {
  const t = useStudyText();
  const saver = useRunSaver(tracking);
  const [index, setIndex] = useState(0);
  const [questions, setQuestions] = useState<ExamBankQuestion[]>(() => items.map((entry) => entry.question));
  const [answers, setAnswers] = useState<Record<number, RunAnswer>>({});
  // The marks set during this run, by position, so the summary can name them and Don't track can offer to keep them.
  const [setMarks, setSetMarks] = useState<Record<number, MarkPatch>>({});
  // Null while running; afterwards the positions the summary covers.
  const [done, setDone] = useState<number[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(items.length * MOCK_SECONDS_PER_QUESTION);
  const view = useRef<HTMLDivElement>(null);

  const answerAt = (position: number): RunAnswer => answers[position] ?? NO_ANSWER;
  const update = (position: number, patch: Partial<RunAnswer>) =>
    setAnswers((previous) => ({ ...previous, [position]: { ...(previous[position] ?? NO_ANSWER), ...patch } }));

  const post = (positions: number[], from: Record<number, RunAnswer>) => {
    const byBank = new Map<string, { questionId: string; result: AttemptResult }[]>();
    for (const position of positions) {
      const result = resultOf(questions[position], from[position] ?? NO_ANSWER);
      if (result === undefined) continue;
      const { slug } = items[position];
      byBank.set(slug, [...(byBank.get(slug) ?? []), { questionId: questions[position].id, result }]);
    }
    for (const [slug, attempts] of byBank) saver.saveAttempts(slug, attempts);
  };

  const mark = (position: number, patch: MarkPatch) => {
    setQuestions((previous) => previous.map((question, at) => (at === position ? applyMarkPatch(question, patch) : question)));
    setSetMarks((previous) => ({ ...previous, [position]: { ...previous[position], ...patch } }));
    saver.saveMarks(items[position].slug, questions[position].id, patch);
  };

  const check = () => {
    if (answerAt(index).picks.length === 0) return;
    const checked = { ...answerAt(index), checked: true };
    update(index, { checked: true });
    post([index], { [index]: checked });
  };

  const grade = (position: number, verdict: AttemptResult) => {
    const graded = { ...answerAt(position), verdict };
    update(position, { verdict });
    post([position], { [position]: graded });
  };

  // A mock exam has no feedback on the way, so it is graded and saved in one go when it ends.
  const finishMock = (unansweredCounts: boolean) => {
    const graded: Record<number, RunAnswer> = {};
    const covered: number[] = [];
    questions.forEach((question, position) => {
      const answer = answerAt(position);
      graded[position] = gradeMock(question, answer, unansweredCounts);
      if (unansweredCounts || isTouched(answer) || setMarks[position]) covered.push(position);
    });
    setAnswers(graded);
    setConfirming(false);
    setDone(covered);
    post(covered, graded);
  };

  const finish = () => {
    if (mock) finishMock(true);
    else setDone(items.map((_, position) => position));
  };

  const leave = () => {
    if (done !== null) return onExit();
    const covered = items.map((_, position) => position).filter((position) => isTouched(answerAt(position)) || setMarks[position]);
    if (covered.length === 0) return onExit();
    if (mock) setConfirming(true);
    else setDone(covered);
  };

  const question = questions[index];
  const answer = answerAt(index);
  const isOpen = question.type === 'openEnded';
  const answered = isQuestionDone(question, answer, mock);
  const next = () => {
    if (!answered) return;
    if (index + 1 < items.length) setIndex(index + 1);
    else finish();
  };

  const pick = (letter: string) => {
    if (answer.checked) return;
    const multi = Array.isArray(question.correctAnswer);
    const picks = !multi ? [letter] : answer.picks.includes(letter) ? answer.picks.filter((entry) => entry !== letter) : [...answer.picks, letter];
    update(index, { picks });
  };

  useInertBehind(view);

  useEffect(() => {
    if (!mock || done !== null) return undefined;
    const id = window.setInterval(() => setSecondsLeft((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearInterval(id);
  }, [mock, done]);
  useEffect(() => {
    if (mock && done === null && secondsLeft === 0) finishMock(true);
  });

  // Enter does the question's next step: check, show the model answer, then move on.
  const enter = () => {
    if (mock) return next();
    if (!isOpen && !answer.checked) return check();
    if (isOpen && !answer.revealed) return update(index, { revealed: true });
    next();
  };

  const runKey = (action: RunnerKeyAction, event: KeyboardEvent) => {
    switch (action.kind) {
      case 'escape':
        return confirming ? setConfirming(false) : leave();
      case 'mark':
        return mark(index, toggleMark(question, action.mark));
      case 'next':
        return next();
      case 'pick':
        return pick(action.letter);
      default:
        // Prevented so a focused button does not also fire its own click.
        event.preventDefault();
        return enter();
    }
  };

  // One window listener, rebuilt each render so it always reads the current question. Typing is left alone.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = runnerKeyAction(event, question, done !== null || confirming);
      if (action) runKey(action, event);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const saveFailed = saver.failed && (
    <div className={css.banner} role="alert">
      <p>{t('runSaveFailed')}</p>
      <Button size="sm" onClick={saver.retry}>{t('runRetry')}</Button>
    </div>
  );

  const labels = { code: t('studyContentCode'), figure: t('studyContentFigure') };
  const nextButton = (
    <Button variant="accent" size="sm" onClick={next}>{t(index + 1 === items.length ? 'runFinish' : 'runNext')}</Button>
  );

  const answerPart = (
    <RunnerAnswer
      question={question} answer={answer} mock={mock} tracking={tracking} labels={labels} nextButton={nextButton}
      index={index} slug={items[index].slug} answered={answered} aiGrading={aiGrading}
      update={(patch) => update(index, patch)} onGrade={(verdict) => grade(index, verdict)}
      onPick={pick} onCheck={check}
    />
  );
  const marksLabel = t(tracking === 'off' ? 'runYourMarksTemp' : 'runYourMarks');

  return createPortal(
    <div ref={view} className={css.focus} role="dialog" aria-modal="true" aria-label={t('sessionDialog')} tabIndex={-1}>
      <div className={css.run}>
        {done !== null ? (
          <>
            {saveFailed}
            <SessionSummary
              mock={mock}
              tracking={tracking}
              entries={done.map((position) => ({
                position, slug: items[position].slug, question: questions[position], answer: answerAt(position), marks: setMarks[position],
              }))}
              onGrade={grade}
              onMark={mark}
              onKeepMarks={onKeepMarks}
              onOpenRedo={onOpenRedo}
              onBack={onExit}
            />
          </>
        ) : (
          <>
            <div className={css.runTop}>
              <Button size="sm" onClick={leave}>
                {t('runLeave')} <KbdBadge>Esc</KbdBadge>
              </Button>
              <ProgressBar value={index / items.length} label={t('runProgress')} />
              {mock && <RunnerTimer secondsLeft={secondsLeft} labels={{ timeLeft: t('practiceTimeLeft'), timeLow: t('practiceTimeLow'), timeCritical: t('practiceTimeCritical') }} />}
              <span className={css.counter}>{t('runCounter', { n: index + 1, total: items.length })}</span>
            </div>
            {confirming && (
              <div className={css.banner} role="alertdialog" aria-label={t('runMockConfirm')}>
                <p>{t('runMockConfirm')}</p>
                <Button size="sm" onClick={() => setConfirming(false)}>{t('runKeepGoing')}</Button>
                <Button variant="accent" size="sm" onClick={() => finishMock(false)}>{t('runLeaveExam')}</Button>
              </div>
            )}
            {saveFailed}
            <RunQuestionLayout
              open={isOpen}
              label={t('runCounter', { n: index + 1, total: items.length })}
              head={<RunHead open={isOpen} tracking={tracking} title={courseTitle || items[index].bankFilename} question={question} />}
              text={<QuestionContent text={question.text} figures={question.figures} labels={labels} />}
              answer={answerPart}
              marksLabel={marksLabel}
              marks={<MarkChips question={question} onMark={(patch) => mark(index, patch)} showKeys />}
            />
            <RunnerKeys open={isOpen} />
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
