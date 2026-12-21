/** The rubric of a revealed open answer and the optional Check with AI. The AI ticks and suggests; the student grades. */
import type { AttemptResult } from '@core/shared/reviewSchedule';
import { gradeAnswer } from '../shared/examStudioApi';
import { aiGradeOf, suggestedGrade, type RunAnswer } from '../shared/runModel';
import { useStudyText, type StudyTextKey } from '../shared/studyLabels';
import { Button } from '../../designNext/ui';
import css from '../shared/session.module.css';
import { Checkbox } from '@components/designNext/ui/Checkbox';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

const GRADES: ReadonlyArray<{ value: AttemptResult; text: StudyTextKey }> = [
  { value: 'correct', text: 'runRight' }, { value: 'partly', text: 'runPartly' }, { value: 'wrong', text: 'runWrong' },
];
const GRADE_NAME: Record<AttemptResult, StudyTextKey> = { correct: 'runRight', partly: 'runPartly', wrong: 'runWrong' };
const GRADE_TONE: Record<AttemptResult, string> = { correct: css.toneRight, partly: css.tonePartly, wrong: css.toneWrong };

// The suggested grade takes the accent; one the AI suggested takes its verdict's colour instead.
function gradeButtonLook(value: AttemptResult, suggestion: AttemptResult, fromAi: boolean): { variant: 'accent' | 'secondary'; className?: string } {
  if (value !== suggestion) return { variant: 'secondary' };
  return fromAi ? { variant: 'secondary', className: GRADE_TONE[value] } : { variant: 'accent' };
}

export function GradeRow({ points, answer, onGrade }: { points: number; answer: RunAnswer; onGrade: (verdict: AttemptResult) => void }) {
  const t = useStudyText();
  const ai = aiGradeOf(answer);
  const suggestion = ai?.verdict ?? suggestedGrade(answer.ticks.length, points);
  return (
    <div className={css.row} role="group" aria-label={t('runHowDidItGo')}>
      {GRADES.map(({ value, text }) => (
        <Button key={value} size="sm" data-suggested={suggestion === value} {...gradeButtonLook(value, suggestion, ai !== undefined)} onClick={() => onGrade(value)}>
          {t(text)}
        </Button>
      ))}
    </div>
  );
}

interface RubricProps {
  points: string[];
  answer: RunAnswer;
  onTicks: (ticks: number[]) => void;
}

const ROW_TONE = { correct: css.optionRight, missed: css.optionWrong };

// Ticks or unticks one rubric point.
const toggleTick = (ticks: number[], position: number) => (ticks.includes(position) ? ticks.filter((tick) => tick !== position) : [...ticks, position]);

interface RubricRowProps {
  point: string;
  position: number;
  answer: RunAnswer;
  graded: ReturnType<typeof aiGradeOf>;
  onTicks: (ticks: number[]) => void;
}

type RowResult = 'correct' | 'missed';
const rowResult = (graded: ReturnType<typeof aiGradeOf>, ticked: boolean): RowResult | undefined => (graded === undefined ? undefined : ticked ? 'correct' : 'missed');

// The tick or cross after a graded point, with its words.
function ResultMark({ result }: { result: RowResult }) {
  const t = useStudyText();
  const right = result === 'correct';
  return <span className={css.rubricMark}><span aria-hidden="true">{right ? '✓' : '✕'}</span> {t(right ? 'runPointCorrect' : 'runPointMissed')}</span>;
}

// One rubric point. Colour follows the tick, so overruling the AI recolours the row. Before a check, rows are neutral.
function RubricRow({ point, position, answer, graded, onTicks }: RubricRowProps) {
  const ticked = answer.ticks.includes(position);
  const result = rowResult(graded, ticked);
  const note = result === 'missed' ? graded?.points[position]?.note : undefined;
  return (
    <label data-result={result} className={`${css.rubricRow} ${result ? ROW_TONE[result] : ''}`}>
      <Checkbox value={ticked ? 'on' : 'off'} onChange={() => onTicks(toggleTick(answer.ticks, position))} />
      <span dir="auto">{point}</span>
      {result && <ResultMark result={result} />}
      {note && <small dir="auto">{note}</small>}
    </label>
  );
}

export function Rubric({ points, answer, onTicks }: RubricProps) {
  const t = useStudyText();
  const graded = aiGradeOf(answer);
  if (points.length === 0) return null;
  return (
    <fieldset className={css.rubric}>
      <legend>{t('runRubric')}</legend>
      {points.map((point, position) => (
        <RubricRow key={position} point={point} position={position} answer={answer} graded={graded} onTicks={onTicks} />
      ))}
    </fieldset>
  );
}

interface AiCheckProps {
  slug: string;
  questionId: string;
  answer: RunAnswer;
  // Writes to the position that asked, so a reply that arrives after Next still lands on its own question.
  onChange: (patch: Partial<RunAnswer>) => void;
}

export function AiCheck({ slug, questionId, answer, onChange }: AiCheckProps) {
  const t = useStudyText();
  const graded = aiGradeOf(answer);
  if (graded) {
    return (
      <div className={`${css.aiResult} ${GRADE_TONE[graded.verdict]}`} role="status">
        <b>{t('runAiSuggests', { grade: t(GRADE_NAME[graded.verdict]) })}</b>
        {graded.feedback && <p className={css.written} dir="auto">{graded.feedback}</p>}
        <span className={css.muted}>{t('runAiYouDecide')}</span>
      </div>
    );
  }
  const empty = answer.text.trim() === '';
  const checking = answer.ai === 'checking';
  const failed = answer.ai === 'failed';
  const check = async () => {
    onChange({ ai: 'checking' });
    try {
      const result = await gradeAnswer(slug, questionId, answer.text);
      onChange({ ai: result, ticks: result.points.flatMap((point, position) => (point.met ? [position] : [])) });
    } catch (error) {
      examsLog.warn('The AI check failed; the student grades without it.', undefined, error);
      onChange({ ai: 'failed' });
    }
  };
  const hint: StudyTextKey = checking ? 'runAiWaitHint' : empty ? 'runAiEmpty' : 'runAiSends';
  return (
    <div className={css.row}>
      <Button variant="accent" size="sm" disabled={empty || checking} onClick={() => void check()}>
        {t(checking ? 'runAiChecking' : failed ? 'runAiRetry' : 'runAiCheck')}
      </Button>
      {failed ? <span className={css.errorText} role="alert">{t('runAiFailed')}</span> : <span className={css.muted}>{t(hint)}</span>}
    </div>
  );
}
