/** The Add questions dialog: pick a kind, then type one, paste a list, or read PDF files. Typing and pasting need no AI. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { parseQuestions, type ParseError, type ParsedQuestion } from '@core/shared/questionParser';
import { Button } from '@components/designNext/ui/Button';
import { AppDialog, AppDialogTitle } from '../../designNext/ui/AppDialog';
import { QuestionContent } from '../shared/QuestionContent';
import { ChoiceForm, OpenForm } from './questionForms';
import type { UploadPicture } from './pictures';
import { fromParsed, sameQuestionKey, type TypedQuestion } from './addDrafts';
import { useStudyText, type StudyTextKey } from '../shared/studyLabels';
import css from '../shared/session.module.css';
import { Checkbox } from '@components/designNext/ui/Checkbox';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

export interface AddQuestionsProps {
  // The texts already in the bank, to catch a question added twice.
  existingTexts: string[];
  onSave: (drafts: TypedQuestion[]) => Promise<number>;
  onChoosePdf: () => void;
  onOpenBank: () => void;
  onClose: () => void;
  onUpload: UploadPicture;
}

type Tab = 'choice' | 'open' | 'paste' | 'pdf';
const TABS: ReadonlyArray<{ key: Tab; text: StudyTextKey; hint: StudyTextKey }> = [
  { key: 'choice', text: 'runChoice', hint: 'addKindChoice' },
  { key: 'open', text: 'addTabOpen', hint: 'addKindOpen' },
  { key: 'paste', text: 'addTabPaste', hint: 'addKindPaste' },
  { key: 'pdf', text: 'addTabPdf', hint: 'addKindPdf' },
];

const PARSE_ERRORS: Record<ParseError, StudyTextKey> = {
  oneOption: 'parseOneOption', tooMany: 'parseTooMany', badKey: 'parseBadKey', order: 'parseOrder', shortText: 'parseShortText', rubricNoAnswer: 'addNeedAnswer',
};

const EXAMPLE = `1. Which cast checks the type at runtime?
A) static_cast
B) dynamic_cast *
Explanation: it uses RTTI.

2. Explain what a virtual destructor solves.
Answer: The derived destructor runs through a base pointer.
Rubric:
- Names the base pointer`;

interface PasteListProps {
  onDirty: (dirty: boolean) => void;
  isDuplicate: (text: string) => boolean;
  saving: boolean;
  onAdd: (drafts: TypedQuestion[]) => Promise<boolean>;
}

// A valid question with no key yet: no correct letter, or no model answer.
const lacksKey = (question: ParsedQuestion, key: unknown[]): boolean =>
  question.errors.length === 0 && (question.type === 'multipleChoice' ? key.length === 0 : !question.idealAnswer);

interface ParsedPreviewProps {
  question: ParsedQuestion;
  included: boolean;
  duplicate: boolean;
  labels: { code: string; figure: string };
  onInclude: (checked: boolean) => void;
}

// One question found in the pasted text: its checkbox, kind, text, options with the key marked, and what is wrong with it.
function ParsedPreview({ question, included, duplicate, labels, onInclude }: ParsedPreviewProps) {
  const t = useStudyText();
  const key = [question.correctAnswer ?? []].flat();
  const noKey = lacksKey(question, key);
  return (
    <li data-question={question.number}>
      <Checkbox aria-label={t('addInclude', { n: question.number })} disabled={question.errors.length > 0} value={included ? 'on' : 'off'} onChange={onInclude} />
      <div>
        <span className={css.row}>
          <b>{question.number}</b>
          <span className={css.badge}>{t(question.type === 'multipleChoice' ? 'runChoice' : 'runOpen')}</span>
          {duplicate && <span className={`${css.badge} ${css.toneTint}`}>{t('addInBank')}</span>}
        </span>
        <div dir="auto"><QuestionContent text={question.text} labels={labels} /></div>
        {question.options && (
          <ul className={css.previewOptions}>
            {Object.entries(question.options).map(([letter, option]) => (
              <li key={letter} dir="auto">
                <b>{letter}</b> <QuestionContent text={option} inline labels={labels} />
                {key.includes(letter) && <span className={css.keyMark}> ✓ {t('answerTag')}</span>}
              </li>
            ))}
          </ul>
        )}
        {question.idealAnswer && <span className={css.muted} dir="auto">{t('runModelAnswer')}: {question.idealAnswer}</span>}
        {noKey && <span className={css.warnText}>{t('addNoKeyYet')}</span>}
        {question.errors.map((error) => <span key={error} className={css.errorText}>{t(PARSE_ERRORS[error])}</span>)}
      </div>
    </li>
  );
}

function PasteList({ isDuplicate, saving, onAdd, onDirty }: PasteListProps) {
  const t = useStudyText();
  const [text, setText] = useState('');
  // Where the student overrode the default: an index mapped to whether to include it.
  const [chosen, setChosen] = useState<Record<number, boolean>>({});
  const report = useRef(onDirty);
  report.current = onDirty;
  const dirty = text.trim() !== '';
  useEffect(() => report.current(dirty), [dirty]);
  const parsed = useMemo(() => parseQuestions(text), [text]);

  // A broken question cannot be added; one already in the bank starts unchecked.
  const included = (question: ParsedQuestion, index: number) => question.errors.length === 0 && (chosen[index] ?? !isDuplicate(question.text));
  const picked = parsed.questions.filter(included);
  const labels = { code: t('studyContentCode'), figure: t('studyContentFigure') };

  const add = () => {
    void onAdd(picked.map(fromParsed)).then((saved) => {
      // The box empties only when everything went in; otherwise what is left stays to be fixed.
      if (saved && picked.length === parsed.questions.length) setText('');
      if (saved) setChosen({});
    });
  };

  return (
    <div className={css.stack}>
      <div className={css.banner}>
        <p>{t('addPasteWhat')}</p>
        {!text && <Button onClick={() => setText(EXAMPLE)}>{t('addPasteExample')}</Button>}
      </div>
    <div className={css.columns}>
      <label className={css.field}>
        <span className={css.label}>{t('addPasteLabel')}</span>
        <textarea
          className={`${css.answer} ${css.pasteBox}`}
          dir="auto"
          placeholder={EXAMPLE}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setChosen({});
          }}
        />
      </label>
      <div className={css.stack}>
        <ul className={css.list} aria-label={t('addPreview')}>
          {parsed.questions.length === 0 && <li className={css.muted}>{t('addPasteEmpty')}</li>}
          {parsed.questions.map((question, index) => (
            <ParsedPreview
              key={index}
              question={question}
              included={included(question, index)}
              duplicate={isDuplicate(question.text)}
              labels={labels}
              onInclude={(checked) => setChosen({ ...chosen, [index]: checked })}
            />
          ))}
        </ul>
        {parsed.unknownKeys.length > 0 && <p className={css.warnText}>{t('addUnknownKeys', { numbers: parsed.unknownKeys.join(', ') })}</p>}
        <div className={css.row}>
          <Button variant="primary" disabled={saving || picked.length === 0} onClick={add}>{t('addToBank', { count: picked.length })}</Button>
        </div>
      </div>
    </div>
    </div>
  );
}

export function AddQuestions({ existingTexts, onSave, onChoosePdf, onOpenBank, onClose, onUpload }: AddQuestionsProps) {
  const t = useStudyText();
  const [tab, setTab] = useState<Tab>('choice');
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<{ added: number } | 'failed' | null>(null);
  const existing = useMemo(() => new Set(existingTexts.map(sameQuestionKey)), [existingTexts]);
  const isDuplicate = (text: string) => existing.has(sameQuestionKey(text));
  // Which tabs hold typed text; closing asks first while any of them does.
  const dirty = useRef<Partial<Record<Tab, boolean>>>({});
  const [asking, setAsking] = useState(false);
  const reportDirty = (from: Tab) => (value: boolean) => {
    dirty.current[from] = value;
  };
  const requestClose = () => {
    if (Object.values(dirty.current).some(Boolean)) setAsking(true);
    else onClose();
  };

  const save = async (drafts: TypedQuestion[]): Promise<boolean> => {
    setSaving(true);
    setOutcome(null);
    try {
      setOutcome({ added: await onSave(drafts) });
      return true;
    } catch (error) {
      examsLog.warn('Saving typed questions failed', undefined, error);
      setOutcome('failed');
      return false;
    } finally {
      setSaving(false);
    }
  };
  const saveOne = async (draft: TypedQuestion, another: boolean) => {
    const saved = await save([draft]);
    if (saved && !another) onClose();
    return saved;
  };
  const form = { saving, isDuplicate, onSave: saveOne, onUpload };

  return (
    <AppDialog open onOpenChange={requestClose} width={tab === 'paste' ? 1100 : 760} initialFocus="dialog">
    <div className={css.stack}>
      <AppDialogTitle className={css.cardTitle}>{t('shellAdd')}</AppDialogTitle>
      <div role="tablist" aria-label={t('addKindLabel')} className={css.kinds}>
        {TABS.map(({ key, text, hint }) => (
          <button key={key} type="button" role="tab" className={css.type} aria-selected={tab === key} onClick={() => { setTab(key); setOutcome(null); }}>
            <b>{t(text)}</b>
            <span>{t(hint)}</span>
          </button>
        ))}
      </div>
      {outcome === 'failed' && <p className={css.errorText} role="alert">{t('addFailed')}</p>}
      {outcome && outcome !== 'failed' && (
        <div className={css.banner} role="status">
          <p>{t('addDone', { count: outcome.added })}</p>
          <Button onClick={onOpenBank}>{t('addOpenBank')}</Button>
        </div>
      )}
      {/* Each way stays mounted while another is shown, so switching tabs never throws away what was typed. */}
      <div hidden={tab !== 'choice'}><ChoiceForm {...form} onDirty={reportDirty('choice')} /></div>
      <div hidden={tab !== 'open'}><OpenForm {...form} onDirty={reportDirty('open')} /></div>
      <div hidden={tab !== 'paste'}><PasteList saving={saving} isDuplicate={isDuplicate} onAdd={save} onDirty={reportDirty('paste')} /></div>
      {tab === 'pdf' && (
        <div className={css.stack}>
          <p className={css.muted}>{t('addPdfText')}</p>
          <div className={css.row}><Button variant="primary" onClick={onChoosePdf}>{t('addChoosePdf')}</Button></div>
        </div>
      )}
      <hr className={css.divider} />
      {asking ? (
        <div className={css.banner} role="alertdialog" aria-label={t('addDiscardAsk')}>
          <p>{t('addDiscardAsk')}</p>
          <Button onClick={() => setAsking(false)}>{t('addKeepEditing')}</Button>
          <Button variant="danger" onClick={onClose}>{t('addDiscard')}</Button>
        </div>
      ) : (
        <div className={css.dialogFooter}>
          <Button onClick={requestClose}>{t('cancel')}</Button>
        </div>
      )}
    </div>
    </AppDialog>
  );
}
