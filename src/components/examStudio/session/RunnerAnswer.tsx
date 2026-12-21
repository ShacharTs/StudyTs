/** The answer part of a session question: option buttons for multiple choice, a text box and the model answer for an open question. */
import type { ReactNode } from 'react';
import type { ExamBankQuestion, TrackingLevel } from '@core/shared/examBank';
import type { AttemptResult } from '@core/shared/reviewSchedule';
import { QuestionContent } from '../shared/QuestionContent';
import { keyLetters, resultOf, type RunAnswer } from '../shared/runModel';
import { AiCheck, GradeRow, Rubric } from './AiCheck';
import { useStudyText, type StudyTextKey } from '../shared/studyLabels';
import { Check, X } from 'lucide-react';
import { Button, KbdBadge } from '../../designNext/ui';
import css from '../shared/session.module.css';

const SAVE_NOTE: Record<TrackingLevel, StudyTextKey> = { off: 'runNotSaved', marks: 'runMarksSaved', full: 'runAnswerSaved' };

type ContentLabels = { code: string; figure: string };

interface AnswerBaseProps {
  question: ExamBankQuestion;
  answer: RunAnswer;
  mock: boolean;
  tracking: TrackingLevel;
  labels: ContentLabels;
  nextButton: ReactNode;
}

// Once checked, the key turns green and a wrong pick red.
function optionTone(feedback: boolean, key: string[] | null, letter: string, picked: boolean): string {
  if (!feedback || key === null) return '';
  if (key.includes(letter)) return css.optionRight;
  return picked ? css.optionWrong : '';
}

// Figma OptionRow: after Check the key gets a tick, a wrong pick a cross, so the result never rests on colour alone.
function OptionMark({ feedback, keyLetters: key, letter, picked }: { feedback: boolean; keyLetters: string[] | null; letter: string; picked: boolean }) {
  if (!feedback || key === null) return null;
  if (key.includes(letter)) return <Check className={css.optionIcon} aria-hidden="true" />;
  return picked ? <X className={css.optionIcon} aria-hidden="true" /> : null;
}

// The options show their key number (Figma), so the feedback names the right one by that number too.
const optionNumbers = (question: ExamBankQuestion, key: string[]): string =>
  key.map((letter) => String(Object.keys(question.options ?? {}).indexOf(letter) + 1)).join(', ');

function ChoiceOptions({ question, answer, feedback, labels, onPick }: { question: ExamBankQuestion; answer: RunAnswer; feedback: boolean; labels: ContentLabels; onPick: (letter: string) => void }) {
  const t = useStudyText();
  const key = keyLetters(question);
  const multi = Array.isArray(question.correctAnswer);
  return (
    <>
      {multi && <p className={css.muted}>{t('runnerPickAll', { count: key?.length ?? 0 })}</p>}
      <div role={multi ? 'group' : 'radiogroup'} aria-label={t('runOptions')} className={css.options}>
        {Object.entries(question.options ?? {}).map(([letter, text], position) => {
          const picked = answer.picks.includes(letter);
          return (
            <button
              key={letter}
              type="button"
              role={multi ? 'checkbox' : 'radio'}
              aria-checked={picked}
              disabled={feedback}
              className={`${css.option} ${optionTone(feedback, key, letter, picked)}`}
              onClick={() => onPick(letter)}
            >
              <KbdBadge>{position + 1}</KbdBadge>
              <span dir="auto"><QuestionContent text={text} inline labels={labels} /></span>
              <OptionMark feedback={feedback} keyLetters={key} letter={letter} picked={picked} />
            </button>
          );
        })}
      </div>
    </>
  );
}

function ChoiceFeedback({ question, answer, labels }: { question: ExamBankQuestion; answer: RunAnswer; labels: ContentLabels }) {
  const t = useStudyText();
  const key = keyLetters(question);
  if (key === null) {
    return (
      <div className={css.feedback} role="status">
        <b>{t('runNoKey')}</b>
        <span className={css.muted}>{t('runNoKeyHint')}</span>
      </div>
    );
  }
  return (
    <div className={css.feedback} role="status">
      <b>{resultOf(question, answer) === 'correct' ? t('runRight') : t('runAnswerIs', { letter: optionNumbers(question, key) })}</b>
      {question.explanation.trim() !== '' && <QuestionContent text={question.explanation} labels={labels} />}
      <QuestionContent text="" figures={question.answerFigures} labels={labels} />
    </div>
  );
}

function RunnerChoices({ question, answer, mock, tracking, labels, nextButton, onPick, onCheck }: AnswerBaseProps & { onPick: (letter: string) => void; onCheck: () => void }) {
  const t = useStudyText();
  // A mock exam has no feedback on the way.
  const feedback = !mock && answer.checked;
  return (
    <>
      <ChoiceOptions question={question} answer={answer} feedback={feedback} labels={labels} onPick={onPick} />
      {feedback && <ChoiceFeedback question={question} answer={answer} labels={labels} />}
      <div className={css.row}>
        {mock || answer.checked ? nextButton : (
          <Button variant="accent" size="sm" disabled={answer.picks.length === 0} onClick={onCheck}>{t('runCheck')}</Button>
        )}
        <span className={css.muted}>{t(mock ? 'runGradeLater' : SAVE_NOTE[tracking])}</span>
      </div>
    </>
  );
}

interface WrittenProps extends AnswerBaseProps {
  // The position in the run: the text box and the AI check start fresh for each question.
  index: number;
  slug: string;
  answered: boolean;
  aiGrading: boolean;
  update: (patch: Partial<RunAnswer>) => void;
  onGrade: (verdict: AttemptResult) => void;
}

// Before the reveal: the button that shows the model answer. After it: the answer, its rubric and the grade buttons.
function WrittenReveal({ question, answer, labels, index, slug, aiGrading, update, onGrade }: Omit<WrittenProps, 'mock' | 'tracking' | 'nextButton' | 'answered'>) {
  const t = useStudyText();
  const solution = question.solution;
  if (!answer.revealed) {
    return (
      <>
        {solution === null && <p className={css.muted}>{t('runNoModel')}</p>}
        <div className={css.row}>
          <Button variant="accent" size="sm" onClick={() => update({ revealed: true })}>
            {t(solution === null ? 'runDone' : 'runShowAnswer')}
          </Button>
        </div>
      </>
    );
  }
  if (solution === null) return null;
  // Figma "How did it go?" card: the model answer, the rubric to tick, the AI check, then the grade.
  return (
    <section className={css.card} aria-labelledby="study-how">
      <h3 id="study-how" className={css.cardTitle}>{t('runHowDidItGo')}</h3>
      <div className={css.feedback}>
        <b>{t('runModelAnswer')}</b>
        <QuestionContent text={solution.idealAnswer} figures={question.answerFigures} labels={labels} />
      </div>
      <Rubric points={solution.rubricPoints} answer={answer} onTicks={(ticks) => update({ ticks })} />
      {aiGrading && <AiCheck key={index} slug={slug} questionId={question.id} answer={answer} onChange={update} />}
      {answer.verdict === undefined && <GradeRow points={solution.rubricPoints.length} answer={answer} onGrade={onGrade} />}
    </section>
  );
}

function RunnerWritten(props: WrittenProps) {
  const { answer, mock, tracking, nextButton, answered, index, update } = props;
  const t = useStudyText();
  return (
    <>
      <label className={css.answerLabel} htmlFor="study-answer">{t('runYourAnswer')}</label>
      <textarea
        id="study-answer"
        key={index}
        dir="auto"
        className={css.answer}
        placeholder={t('runAnswerPlaceholder')}
        value={answer.text}
        onChange={(event) => update({ text: event.target.value })}
      />
      {!mock && <WrittenReveal {...props} />}
      {(mock || answered) && (
        <div className={css.row}>
          {nextButton}
          <span className={css.muted}>{t(mock ? 'runGradeLater' : SAVE_NOTE[tracking])}</span>
        </div>
      )}
    </>
  );
}

type RunnerAnswerProps = Omit<WrittenProps, 'update'> & {
  update: (patch: Partial<RunAnswer>) => void;
  onPick: (letter: string) => void;
  onCheck: () => void;
};

// An open question is written; any other is picked from its options.
export function RunnerAnswer({ onPick, onCheck, ...props }: RunnerAnswerProps) {
  if (props.question.type === 'openEnded') return <RunnerWritten {...props} />;
  return <RunnerChoices {...props} onPick={onPick} onCheck={onCheck} />;
}
