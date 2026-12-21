/** The student's marks on one question: buttons to set them, and the read-only badges lists show. Every mark is an icon and a word, never colour alone. */
import type { ReactNode } from 'react';
import type { ExamBankQuestion, ExamDifficulty, MarkPatch } from '@core/shared/examBank';
import { DIFFICULTY_KEYS, STAR_KEY, STATUS_KEYS, isMarkSet, toggleMark, type Mark } from './markKeys';
import { statusOf, type Status } from './sessionModel';
import { useStudyText, type StudyTextKey } from './studyLabels';
import css from './session.module.css';
import { Pill, type PillTone } from '../../designNext/ui/Pill';
import { KbdBadge } from '../../designNext/ui/KbdBadge';
import styles from '../../designNext/study/RunnerTimer.module.css';

// Figma 01.9 DifficultyBars: four rising bars, level 1 Easy … 4 Super hard. The tint deepens with the level; the count of lit bars carries the meaning.
function DifficultyBars({ level, label }: { level: number; label?: string }) {
  return (
    <span className={styles.bars} data-level={level} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {[1, 2, 3, 4].map((bar) => <span key={bar} className={styles.bar} data-on={bar <= level} />)}
    </span>
  );
}

const DIFFICULTY_TEXT: Record<ExamDifficulty, StudyTextKey> = {
  easy: 'markEasy', medium: 'markMedium', hard: 'markHard', superHard: 'markSuperHard',
};
const STATUS_LABEL: Record<Status, StudyTextKey> = { redo: 'markRedo', gotIt: 'markGotIt', notSure: 'markNotSure' };
const STATUS_ICON: Record<Status, string> = { redo: '↻', gotIt: '✓', notSure: '?' };

const DIFFICULTY_BARS: Record<ExamDifficulty, number> = { easy: 1, medium: 2, hard: 3, superHard: 4 };
const STATUS_TONE: Record<Status, string> = { redo: css.toneDanger, gotIt: css.toneQuiet, notSure: css.toneTint };

// One to four rising bars, so difficulty reads without colour.
function Bars({ level }: { level: number }) {
  return (
    <svg width="11" height="10" viewBox="0 0 11 10" aria-hidden="true">
      {[0, 1, 2, 3].map((bar) => (
        <rect key={bar} x={bar * 2.8} y={10 - (3 + bar * 2.3)} width="1.9" height={3 + bar * 2.3} rx="0.6" fill="currentColor" opacity={bar < level ? 1 : 0.25} />
      ))}
    </svg>
  );
}

export interface MarkChipsProps {
  question: Pick<ExamBankQuestion, 'marks' | 'learning'>;
  onMark: (patch: MarkPatch) => void;
  // Only the practice screen listens for the keys, so only it shows them.
  showKeys?: boolean;
  // For a question still being typed: status and star only make sense once it has been practised.
  difficultyOnly?: boolean;
}

export function MarkChips({ question, onMark, showKeys, difficultyOnly }: MarkChipsProps) {
  const t = useStudyText();
  const chip = (id: string, mark: Mark, tone: string, icon: ReactNode, label: string, key: string) => (
    <button
      key={id}
      type="button"
      className={`${css.mark} ${tone}`}
      aria-pressed={isMarkSet(question, mark)}
      aria-keyshortcuts={showKeys ? key.toUpperCase() : undefined}
      onClick={() => onMark(toggleMark(question, mark))}
    >
      {icon}
      {label}
      {showKeys && <span aria-hidden="true"><KbdBadge>{key.toUpperCase()}</KbdBadge></span>}
    </button>
  );
  const glyph = (text: string) => <span className={css.glyph} aria-hidden="true">{text}</span>;
  return (
    <div className={css.markRows}>
      <div role="group" aria-label={t('markGroupDifficulty')} className={css.marks}>
        {DIFFICULTY_KEYS.map(({ key, value }) =>
          chip(value, { group: 'difficulty', value }, css.toneQuiet, <Bars level={DIFFICULTY_BARS[value]} />, t(DIFFICULTY_TEXT[value]), key))}
      </div>
      {!difficultyOnly && (
        <div role="group" aria-label={t('markGroupStatus')} className={css.marks}>
          {STATUS_KEYS.map(({ key, value }) =>
            chip(value, { group: 'status', value }, STATUS_TONE[value], glyph(STATUS_ICON[value]), t(STATUS_LABEL[value]), key))}
          {chip('starred', { group: 'starred' }, css.toneTint, glyph('★'), t('markStar'), STAR_KEY)}
        </div>
      )}
    </div>
  );
}

const hasMarkBadges = (marks: ExamBankQuestion['marks']): boolean => Boolean(marks?.difficulty || marks?.starred || marks?.note);
const hasBadges = (status: Status | null | undefined, marks: ExamBankQuestion['marks']): boolean => Boolean(status) || hasMarkBadges(marks) || (marks?.tags?.length ?? 0) > 0;

function StatusBadge({ status }: { status: Status }) {
  const t = useStudyText();
  return <span className={`${css.badge} ${STATUS_TONE[status]}`}><span className={css.glyph} aria-hidden="true">{STATUS_ICON[status]}</span>{t(STATUS_LABEL[status])}</span>;
}

export function MarkBadges({ question }: { question: Pick<ExamBankQuestion, 'marks' | 'learning'> }) {
  const t = useStudyText();
  const status = statusOf(question);
  const { difficulty, starred, note, tags = [] } = question.marks ?? {};
  if (!hasBadges(status, question.marks)) return null;
  return (
    <span className={css.marks}>
      {status && <StatusBadge status={status} />}
      {difficulty && <span className={`${css.badge} ${css.toneQuiet}`}><Bars level={DIFFICULTY_BARS[difficulty]} />{t(DIFFICULTY_TEXT[difficulty])}</span>}
      {starred && <span className={`${css.badge} ${css.toneTint}`}><span className={css.glyph} aria-hidden="true">★</span>{t('markStarred')}</span>}
      {note && <span className={`${css.badge} ${css.noteBadge}`} title={note} dir="auto">{t('noteShown', { text: note })}</span>}
      {tags.map((tag) => <span key={tag} className={css.badge} dir="auto">#{tag}</span>)}
    </span>
  );
}

const STATUS_PILL: Record<Status, PillTone> = { redo: 'warning', notSure: 'warning', gotIt: 'success' };

/** Figma BankRow › Marks: the status as a dotted Pill, Starred as a neutral Pill, then the difficulty bars. */
export function RowMarks({ question }: { question: Pick<ExamBankQuestion, 'marks' | 'learning'> }) {
  const t = useStudyText();
  const status = statusOf(question);
  const difficulty = question.marks?.difficulty;
  return (
    <span className={css.rowMarks}>
      {status && <Pill tone={STATUS_PILL[status]} showDot>{t(STATUS_LABEL[status])}</Pill>}
      {question.marks?.starred && <Pill tone="neutral" showDot>{t('markStarred')}</Pill>}
      {difficulty && <DifficultyBars level={DIFFICULTY_BARS[difficulty]} label={t(DIFFICULTY_TEXT[difficulty])} />}
    </span>
  );
}

// Figma QuestionCard head: the difficulty as bars only, at the end of the meta line. Nothing when no difficulty is set.
export function QuestionDifficulty({ question }: { question: Pick<ExamBankQuestion, 'marks'> }) {
  const t = useStudyText();
  const difficulty = question.marks?.difficulty;
  return difficulty ? <DifficultyBars level={DIFFICULTY_BARS[difficulty]} label={t(DIFFICULTY_TEXT[difficulty])} /> : null;
}
