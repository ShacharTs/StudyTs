/** One question on its own page: the text with the student's marks under it, answers that can be tapped, and the way to the next one. */
import { useState, type ReactNode } from 'react';
import type { MarkPatch } from '@core/shared/examBank';
import { FocusView } from '../shared/FocusView';
import { InlineDelete } from '../shared/InlineDelete';
import { MarkChips } from '../shared/MarkChips';
import { QuestionContent } from '../shared/QuestionContent';
import { gradeChoice, keyLetters } from '../shared/runModel';
import { isAnswered, NOT_TRIED, type StudyItem, type Tried } from '../shared/studyModel';
import { useStudyText } from '../shared/studyLabels';
import { Button } from '@components/designNext/ui/Button';
import css from '../shared/session.module.css';

export type RenderAnswer = (item: StudyItem, hideOptions?: boolean) => ReactNode;
type OnMark = (item: StudyItem, patch: MarkPatch) => void;

const parseTags = (text: string) => text.split(',').map((tag) => tag.trim().toLowerCase().replace(/^#/, '')).filter(Boolean);

// A note or tags save when the field is left, so one request is sent per edit and not one per letter.
export function NoteAndTags({ item, onMark }: { item: StudyItem; onMark: OnMark }) {
  const t = useStudyText();
  const savedNote = item.question.marks?.note ?? '';
  const savedTags = (item.question.marks?.tags ?? []).join(', ');
  const [note, setNote] = useState(savedNote);
  const [tags, setTags] = useState(savedTags);
  return (
    <div className={css.fields}>
      <label className={css.field}>
        <span className={css.label}>{t('myNote')}</span>
        <input className={css.input} dir="auto" value={note} onChange={(event) => setNote(event.target.value)} onBlur={() => {
          if (note.trim() !== savedNote) onMark(item, { note: note.trim() || null });
        }} />
      </label>
      <label className={css.field}>
        <span className={css.label}>{t('tagsLabel')}</span>
        <input className={css.input} dir="auto" value={tags} onChange={(event) => setTags(event.target.value)} onBlur={() => {
          const next = parseTags(tags);
          if (next.join(', ') !== savedTags) onMark(item, { tags: next.length > 0 ? next : null });
        }} />
      </label>
    </div>
  );
}


interface AnswerProps {
  item: StudyItem;
  tried: Tried;
  onTried: (next: Tried) => void;
  renderAnswer: RenderAnswer;
}

type OptionResult = 'right' | 'wrong' | undefined;

// The key shows green whether or not it was picked; a wrong pick shows red.
function resultOfOption(isKey: boolean, picked: boolean): OptionResult {
  if (isKey) return 'right';
  return picked ? 'wrong' : undefined;
}

interface OptionProps {
  letter: string;
  text: string;
  multi: boolean;
  picked: boolean;
  result: OptionResult;
  disabled: boolean;
  onPick: () => void;
}

function Option({ letter, text, multi, picked, result, disabled, onPick }: OptionProps) {
  const t = useStudyText();
  const labels = { code: t('studyContentCode'), figure: t('studyContentFigure') };
  const tone = result === 'right' ? css.optionRight : result === 'wrong' ? css.optionWrong : '';
  return (
    <button type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={picked} disabled={disabled} className={`${css.option} ${css.pageOption} ${tone}`} onClick={onPick}>
      <b>{letter}</b>
      <span dir="auto"><QuestionContent text={text} inline labels={labels} /></span>
      <span className={css.rubricMark}>{result && <><span aria-hidden="true">{result === 'right' ? '✓' : '✕'}</span> {t(result === 'right' ? 'runRight' : 'runWrong')}</>}</span>
    </button>
  );
}

// The verdict, a way to try again, and the same answer tools the list had.
function AfterCheck({ item, tried, onTried, renderAnswer }: AnswerProps) {
  const t = useStudyText();
  const verdict = gradeChoice(item.question, tried.picks) === 'correct' ? t('runRight') : t('runAnswerIs', { letter: (keyLetters(item.question) ?? []).join(', ') });
  return (
    <>
      {tried.picks.length > 0 && <p role="status">{verdict}</p>}
      <div className={css.row}>
        <Button onClick={() => onTried(NOT_TRIED)}>{t('pageTryAgain')}</Button>
      </div>
      {renderAnswer(item, true)}
    </>
  );
}

const toggled = (picks: string[], letter: string): string[] => (picks.includes(letter) ? picks.filter((entry) => entry !== letter) : [...picks, letter]);

// Before the answer is shown: Check (when several letters are right) and Show answer.
function ChoiceActions({ multi, tried, onTried }: { multi: boolean; tried: Tried; onTried: AnswerProps['onTried'] }) {
  const t = useStudyText();
  return (
    <>
      {multi && <Button variant="accent" className={css.big} disabled={tried.picks.length === 0} onClick={() => onTried({ ...tried, shown: true })}>{t('runCheck')}</Button>}
      <div className={css.row}>
        <Button onClick={() => onTried({ ...tried, picks: [], shown: true })}>{t('runShowAnswer')}</Button>
      </div>
    </>
  );
}

function Choices({ item, tried, onTried, renderAnswer }: AnswerProps) {
  const t = useStudyText();
  const { question } = item;
  const key = keyLetters(question) ?? [];
  const multi = Array.isArray(question.correctAnswer);
  const pick = (letter: string) => {
    if (!multi) return onTried({ ...tried, picks: [letter], shown: true });
    onTried({ ...tried, picks: toggled(tried.picks, letter) });
  };
  return (
    <>
      {multi && !tried.shown && <p className={css.muted}>{t('runnerPickAll', { count: key.length })}</p>}
      <div role={multi ? 'group' : 'radiogroup'} aria-label={t('runOptions')} className={css.options}>
        {Object.entries(question.options ?? {}).map(([letter, text]) => (
          <Option
            key={letter}
            letter={letter}
            text={text}
            multi={multi}
            picked={tried.picks.includes(letter)}
            result={tried.shown ? resultOfOption(key.includes(letter), tried.picks.includes(letter)) : undefined}
            disabled={tried.shown}
            onPick={() => pick(letter)}
          />
        ))}
      </div>
      {!tried.shown && <ChoiceActions multi={multi} tried={tried} onTried={onTried} />}
      {tried.shown && <AfterCheck item={item} tried={tried} onTried={onTried} renderAnswer={renderAnswer} />}
    </>
  );
}

function Written({ item, tried, onTried, renderAnswer }: AnswerProps) {
  const t = useStudyText();
  return (
    <>
      <textarea className={css.answer} dir="auto" aria-label={t('runYourAnswer')} placeholder={t('runYourAnswer')} value={tried.text} onChange={(event) => onTried({ ...tried, text: event.target.value })} />
      {tried.shown ? (
        <>
          {renderAnswer(item)}
          <div className={css.row}>
            <Button onClick={() => onTried({ ...tried, shown: false })}>{t('hideAnswer')}</Button>
          </div>
        </>
      ) : (
        <Button variant="accent" className={css.big} onClick={() => onTried({ ...tried, shown: true })}>{t('runShowAnswer')}</Button>
      )}
    </>
  );
}

// With no key there is nothing to tap against or to hide, so the answer card is shown as it is.
function Answer(props: AnswerProps) {
  if (!isAnswered(props.item.question)) return <>{props.renderAnswer(props.item)}</>;
  return props.item.question.options ? <Choices {...props} /> : <Written {...props} />;
}

export interface QuestionPageProps extends AnswerProps {
  position: number;
  total: number;
  onStep: (by: -1 | 1) => void;
  onClose: () => void;
  onMark: OnMark;
  onDelete: (item: StudyItem) => void;
}

export function QuestionPage({ position, total, onStep, onClose, onMark, onDelete, ...answer }: QuestionPageProps) {
  const t = useStudyText();
  const { item } = answer;
  const { question } = item;
  const labels = { code: t('studyContentCode'), figure: t('studyContentFigure') };
  return (
    <FocusView label={t('pageDialog')} onClose={onClose}>
      <article className={css.pageCard}>
        <div className={css.cardHead}>
          <Button onClick={onClose}>{t('pageBack')}</Button>
          <span className={css.muted}>{t('pageWhere', { n: position, total })}</span>
        </div>
        <div>
          <h2 className={css.pageTitle}>{t(question.type === 'multipleChoice' ? 'runChoice' : 'runOpen')}</h2>
          <p className={`${css.muted} ${css.pageSource}`} dir="auto">{item.bankFilename}</p>
        </div>
        <div className={css.questionBox}>
          <div className={css.questionText} dir="auto"><QuestionContent text={question.text} figures={question.figures} labels={labels} /></div>
          <div className={css.pageMarks}>
            <span className={css.label}>{t('runYourMarks')}</span>
            <MarkChips question={question} onMark={(patch) => onMark(item, patch)} />
          </div>
        </div>
        <Answer {...answer} />
        <div className={css.pair}>
          <Button disabled={position <= 1} onClick={() => onStep(-1)}>{t('pagePrevious')}</Button>
          <Button disabled={position >= total} onClick={() => onStep(1)}>{t('pageNext')}</Button>
        </div>
        <NoteAndTags key={`${question.id}|${question.marks?.note ?? ''}|${(question.marks?.tags ?? []).join()}`} item={item} onMark={onMark} />
        <InlineDelete key={question.id} label={t('deleteQuestion')} question={t('deleteQuestionText')} onConfirm={() => onDelete(item)} />
      </article>
    </FocusView>
  );
}
