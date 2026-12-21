/** Typing one question: the multiple-choice form and the open-question form. */
import { useEffect, useRef, useState } from 'react';
import type { ExamDifficulty } from '@core/shared/examBank';
import { Button } from '@components/designNext/ui/Button';
import { MarkChips } from '../shared/MarkChips';
import { withPictures, type TypedQuestion } from './addDrafts';
import { PictureField, Preview } from './pictures';
import { usePictures, type Pictures, type UploadPicture } from './usePictures';
import { useStudyText, type StudyTextKey } from '../shared/studyLabels';
import css from '../shared/session.module.css';
import { Checkbox } from '@components/designNext/ui/Checkbox';

const LETTERS = 'ABCDEF';
const MIN_OPTIONS = 2;
const MAX_RUBRIC = 10;

export interface QuestionFormProps {
  // Resolves true once the question is saved, so the form knows it may empty itself. `another` keeps the dialog open.
  onSave: (draft: TypedQuestion, another: boolean) => Promise<boolean>;
  // Told whether the form holds typed text that closing would lose.
  onDirty: (dirty: boolean) => void;
  isDuplicate: (text: string) => boolean;
  saving: boolean;
  onUpload: UploadPicture;
}

interface Choice {
  text: string;
  correct: boolean;
}

const emptyChoices = (): Choice[] => Array.from({ length: MIN_OPTIONS }, () => ({ text: '', correct: false }));

function useDirty(dirty: boolean, report: (dirty: boolean) => void): void {
  const latest = useRef(report);
  latest.current = report;
  useEffect(() => latest.current(dirty), [dirty]);
}

function Errors({ keys }: { keys: StudyTextKey[] }) {
  const t = useStudyText();
  if (keys.length === 0) return null;
  return <ul className={css.errorList}>{keys.map((key) => <li key={key} role="alert">{t(key)}</li>)}</ul>;
}

// The student's own difficulty mark, set while typing. The same chips as everywhere else; only difficulty is kept.
function Difficulty({ value, onChange }: { value: ExamDifficulty | undefined; onChange: (next: ExamDifficulty | undefined) => void }) {
  return (
    <MarkChips
      question={{ marks: value ? { difficulty: value } : undefined }}
      difficultyOnly
      onMark={(patch) => onChange(patch.difficulty ?? undefined)}
    />
  );
}

function Buttons({ saving, onSubmit }: { saving: boolean; onSubmit: (another: boolean) => void }) {
  const t = useStudyText();
  return (
    <div className={`${css.row} ${css.stickyRow}`}>
      <Button variant="primary" disabled={saving} onClick={() => onSubmit(true)}>{t('addSaveAnother')}</Button>
      <Button disabled={saving} onClick={() => onSubmit(false)}>{t('studySave')}</Button>
    </div>
  );
}

// Options only need their own preview when one holds maths or code.
function optionsPreviewText(choices: Choice[]): string {
  if (!choices.some((choice) => /[$`]/.test(choice.text))) return '';
  return choices.map((choice, index) => `${LETTERS[index]}) ${choice.text}`).join('\n');
}

// A picture or a drawing on the question or its answer.
const hasAttachments = (question: Pictures, answer: Pictures): boolean => question.figures.length + answer.figures.length > 0 || question.drawing || answer.drawing;

// One option: its correct checkbox, letter, text and the remove button.
function ChoiceRow({ index, choice, removable, onChange, onRemove }: { index: number; choice: Choice; removable: boolean; onChange: (next: Partial<Choice>) => void; onRemove: () => void }) {
  const t = useStudyText();
  return (
    <div className={css.choiceRow}>
      <Checkbox aria-label={t('addIsCorrect', { letter: LETTERS[index] })} value={choice.correct ? 'on' : 'off'} onChange={(checked) => onChange({ correct: checked })} />
      <b aria-hidden="true">{LETTERS[index]}</b>
      <input className={css.input} dir="auto" aria-label={t('addOption', { letter: LETTERS[index] })} value={choice.text} onChange={(event) => onChange({ text: event.target.value })} />
      {removable && <button type="button" className={css.ghost} aria-label={t('addRemoveOption', { letter: LETTERS[index] })} onClick={onRemove}>×</button>}
    </div>
  );
}

// The question text must be there and new.
function textProblems(text: string, isDuplicate: (text: string) => boolean): StudyTextKey[] {
  if (!text.trim()) return ['addNeedText'];
  return isDuplicate(text) ? ['addDuplicate'] : [];
}

// What stops a multiple-choice question from being saved.
function choiceProblems(text: string, choices: Choice[], isDuplicate: (text: string) => boolean): StudyTextKey[] {
  const found = textProblems(text, isDuplicate);
  if (choices.some((choice) => !choice.text.trim())) found.push('addNeedOptions');
  if (!choices.some((choice) => choice.correct)) found.push('addNeedKey');
  return found;
}

export function ChoiceForm({ onSave, isDuplicate, saving, onDirty, onUpload }: QuestionFormProps) {
  const t = useStudyText();
  const [text, setText] = useState('');
  const [choices, setChoices] = useState<Choice[]>(emptyChoices);
  const [explanation, setExplanation] = useState('');
  const [difficulty, setDifficulty] = useState<ExamDifficulty>();
  const [errors, setErrors] = useState<StudyTextKey[]>([]);

  const questionPictures = usePictures(onUpload);
  const answerPictures = usePictures(onUpload);
  const attached = hasAttachments(questionPictures, answerPictures);
  useDirty(attached || Boolean(text.trim() || explanation.trim()) || choices.some((choice) => choice.text.trim() !== ''), onDirty);

  const change = (at: number, next: Partial<Choice>) => setChoices(choices.map((choice, index) => (index === at ? { ...choice, ...next } : choice)));

  const submit = (another: boolean) => {
    const found = choiceProblems(text, choices, isDuplicate);
    setErrors(found);
    if (found.length > 0) return;
    const correct = choices.flatMap((choice, index) => (choice.correct ? [LETTERS[index]] : []));
    void onSave({
      type: 'multipleChoice',
      text: text.trim(),
      options: Object.fromEntries(choices.map((choice, index) => [LETTERS[index], choice.text.trim()])),
      correctAnswer: correct.length === 1 ? correct[0] : correct,
      explanation: explanation.trim(),
      ...withPictures(questionPictures.figures, answerPictures.figures),
      ...(difficulty ? { marks: { difficulty } } : {}),
    }, another).then((saved) => {
      if (!saved) return;
      setText('');
      setChoices(emptyChoices());
      setExplanation('');
      questionPictures.reset();
      answerPictures.reset();
    });
  };

  return (
    <div className={css.card}>
      <label className={css.field}>
        <span className={css.label}>{t('addQuestionLabel')}</span>
        <textarea className={css.answer} dir="auto" value={text} onChange={(event) => setText(event.target.value)} onPaste={questionPictures.onPaste} />
      </label>
      <span className={css.muted}>{t('addFormatHint')}</span>
      <Preview label={t('addPreviewQuestion')} text={text} />
      <PictureField side="question" pictures={questionPictures} />
      <span className={css.label}>{t('addOptionsLabel')}</span>
      {choices.map((choice, index) => (
        <ChoiceRow
          key={index}
          index={index}
          choice={choice}
          removable={choices.length > MIN_OPTIONS}
          onChange={(next) => change(index, next)}
          onRemove={() => setChoices(choices.filter((_, at) => at !== index))}
        />
      ))}
      <Preview label={t('addPreviewOptions')} text={optionsPreviewText(choices)} />
      {choices.length < LETTERS.length && (
        <div className={css.row}>
          <Button onClick={() => setChoices([...choices, { text: '', correct: false }])}>{t('addMoreOption')}</Button>
        </div>
      )}
      <label className={css.field}>
        <span className={css.label}>{t('addExplanation')}</span>
        <input className={css.input} dir="auto" value={explanation} onChange={(event) => setExplanation(event.target.value)} onPaste={answerPictures.onPaste} />
      </label>
      <Preview label={t('addPreviewAnswer')} text={explanation} />
      <PictureField side="answer" pictures={answerPictures} />
      <Difficulty value={difficulty} onChange={setDifficulty} />
      <Errors keys={errors} />
      <Buttons saving={saving || questionPictures.blocksSaving || answerPictures.blocksSaving} onSubmit={submit} />
    </div>
  );
}

export function OpenForm({ onSave, isDuplicate, saving, onDirty, onUpload }: QuestionFormProps) {
  const t = useStudyText();
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState('');
  const [points, setPoints] = useState<string[]>([]);
  const [difficulty, setDifficulty] = useState<ExamDifficulty>();
  const [errors, setErrors] = useState<StudyTextKey[]>([]);

  const questionPictures = usePictures(onUpload);
  const answerPictures = usePictures(onUpload);
  const attached = hasAttachments(questionPictures, answerPictures);
  useDirty(attached || Boolean(text.trim() || answer.trim() || points.some((point) => point.trim())), onDirty);

  const submit = (another: boolean) => {
    const rubric = points.map((point) => point.trim()).filter(Boolean);
    // A drawing can be the whole answer; the bank still needs words to show with it.
    const written = answer.trim() || (answerPictures.figures.length > 0 ? t('addAnswerIsPicture') : '');
    const found = [...textProblems(text, isDuplicate), ...(rubric.length > 0 && !written ? ['addNeedAnswer' as const] : [])];
    setErrors(found);
    if (found.length > 0) return;
    void onSave({
      type: 'openEnded',
      text: text.trim(),
      ...(written ? { solution: { idealAnswer: written, rubricPoints: rubric } } : {}),
      ...withPictures(questionPictures.figures, answerPictures.figures),
      ...(difficulty ? { marks: { difficulty } } : {}),
    }, another).then((saved) => {
      if (!saved) return;
      setText('');
      setAnswer('');
      setPoints([]);
      questionPictures.reset();
      answerPictures.reset();
    });
  };

  return (
    <div className={css.card}>
      <label className={css.field}>
        <span className={css.label}>{t('addQuestionLabel')}</span>
        <textarea className={css.answer} dir="auto" value={text} onChange={(event) => setText(event.target.value)} onPaste={questionPictures.onPaste} />
      </label>
      <span className={css.muted}>{t('addFormatHint')}</span>
      <Preview label={t('addPreviewQuestion')} text={text} />
      <PictureField side="question" pictures={questionPictures} />
      <label className={css.field}>
        <span className={css.label}>{t('addModelAnswer')}</span>
        <textarea className={css.answer} dir="auto" value={answer} onChange={(event) => setAnswer(event.target.value)} onPaste={answerPictures.onPaste} />
      </label>
      <Preview label={t('addPreviewAnswer')} text={answer} />
      <PictureField side="answer" pictures={answerPictures} />
      {points.map((point, index) => (
        <div key={index} className={css.choiceRow}>
          <input className={css.input} dir="auto" aria-label={t('addRubricPoint', { n: index + 1 })} value={point} onChange={(event) => setPoints(points.map((entry, at) => (at === index ? event.target.value : entry)))} />
          <button type="button" className={css.ghost} aria-label={t('addRemovePoint', { n: index + 1 })} onClick={() => setPoints(points.filter((_, at) => at !== index))}>×</button>
        </div>
      ))}
      {points.length < MAX_RUBRIC && (
        <div className={css.row}>
          <Button onClick={() => setPoints([...points, ''])}>{t('addMorePoint')}</Button>
        </div>
      )}
      <Difficulty value={difficulty} onChange={setDifficulty} />
      <Errors keys={errors} />
      <Buttons saving={saving || questionPictures.blocksSaving || answerPictures.blocksSaving} onSubmit={submit} />
    </div>
  );
}
