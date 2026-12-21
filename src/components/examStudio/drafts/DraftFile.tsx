/** The review of one file: Add or Skip for each question, with an editor, the PDF, and a confirm before anything is discarded. */
import { useCallback, useEffect, useState } from 'react';
import type { ExamBankQuestion } from '@core/shared/examBank';
import { sendDraftEdit, type DraftDetail } from '../shared/examStudioApi';
import { FocusView } from '../shared/FocusView';
import { PdfViewer } from '../sources/PdfViewer';
import { QuestionContent } from '../shared/QuestionContent';
import { QuestionEditor } from '../bank/QuestionEditor';
import { AppDialog } from '../../designNext/ui/AppDialog';
import { diffQuestionPatch, type QuestionDraft } from '../shared/studyModel';
import { keyLetters } from '../shared/runModel';
import { useStudyText, type StudyLabels } from '../shared/studyLabels';
import { Button } from '@components/designNext/ui/Button';
import seg from '../../designNext/ui/SegmentedControl.module.css';
import css from '../shared/session.module.css';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

type Choice = 'add' | 'skip';

export interface DraftFileProps {
  slug: string;
  name: string;
  labels: StudyLabels;
  load: (slug: string) => Promise<DraftDetail>;
  accept: (slug: string, ids: string[]) => Promise<{ added: number; remaining: number }>;
  discard: (slug: string, ids: string[]) => Promise<{ remaining: number }>;
  onClose: () => void;
  onChanged: (message: string, added: boolean) => void;
}

export function DraftFile({ slug, name, labels, load, accept, discard, onClose, onChanged }: DraftFileProps) {
  const t = useStudyText();
  const [draft, setDraft] = useState<DraftDetail | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [showPdf, setShowPdf] = useState(false);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const read = useCallback(async () => {
    try {
      setDraft(await load(slug));
    } catch (cause) {
      examsLog.warn('Reading a draft failed', undefined, cause);
      setError(t('draftListFailed'));
    }
  }, [load, slug, t]);
  // Read once per file: the later reads follow a change made here.
  useEffect(() => {
    void read();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const questions = draft?.questions ?? [];
  // A question the course already has starts as Skip; the student's own choice wins.
  const choiceOf = (id: string): Choice => choices[id] ?? (draft?.repeats.includes(id) ? 'skip' : 'add');
  const idsWith = (choice: Choice) => questions.filter((question) => choiceOf(question.id) === choice).map((question) => question.id);
  const adding = idsWith('add');
  const skipped = idsWith('skip');

  const act = async (task: () => Promise<void>, failure: string) => {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (cause) {
      examsLog.warn('Changing a draft failed', undefined, cause);
      setError(failure);
    } finally {
      setBusy(false);
    }
  };
  const finish = async (remaining: number, message: string, added: boolean) => {
    if (remaining === 0) onClose();
    else await read();
    onChanged(message, added);
  };
  const addPicked = () => act(async () => {
    const result = await accept(slug, adding);
    await finish(result.remaining, t('addDone', { count: result.added }), true);
  }, t('addFailed'));
  const discardSkipped = () => {
    void act(async () => {
      const result = await discard(slug, skipped);
      await finish(result.remaining, t('draftDiscarded'), false);
    }, labels.errorGeneric);
  };
  const saveEdit = (id: string, changed: QuestionDraft) => act(async () => {
    const original = questions.find((question) => question.id === id)!;
    const patch = diffQuestionPatch(original, changed);
    if (Object.keys(patch).length > 0) setDraft(await sendDraftEdit(slug, id, patch));
    setEditing(null);
  }, labels.errorGeneric);

  const contentLabels = { code: labels.contentCode, figure: labels.contentFigure };
  const at = Math.min(selected, Math.max(0, questions.length - 1));
  const question = questions[at];
  const answerOf = (entry: ExamBankQuestion) => keyLetters(entry)?.join(', ') ?? entry.solution?.idealAnswer;
  const warningOf = (entry: ExamBankQuestion) => {
    if (draft?.repeats.includes(entry.id)) return t('addInBank');
    return answerOf(entry) ? '' : t('addNoKeyYet');
  };
  return (
    <FocusView label={t('draftTitle', { name })} wide onClose={onClose}>
      <div className={css.cardHead}>
        <Button onClick={onClose}>{t('draftClose')}</Button>
        <h2 className={css.pageTitle} dir="auto">{t('draftTitle', { name })}</h2>
        <Button aria-expanded={showPdf} onClick={() => setShowPdf(!showPdf)}>{t(showPdf ? 'draftHidePdf' : 'draftOpenPdf')}</Button>
      </div>
      <p className={css.muted}>{t('draftNote')}</p>
      {showPdf && <PdfViewer slug={slug} name={name} />}
      {question && (
        <div className={css.split}>
          <DraftRail questions={questions} at={at} skippedIds={skipped} warningOf={warningOf} onSelect={(position) => { setSelected(position); setEditing(null); }} />
          <article className={css.pageCard}>
            <div className={css.cardHead}>
              <span className={css.muted}>{t(question.type === 'multipleChoice' ? 'draftChoiceType' : 'draftOpenType')}</span>
              <span className={css.row}>
                {/* The same control as the Study views, so the pressed choice is easy to see. */}
                <span className={`${seg.seg} ${css.choice}`} role="group" aria-label={t('draftQuestion', { n: at + 1 })}>
                  {(['add', 'skip'] as const).map((value) => (
                    <button key={value} type="button" className={seg.button} aria-pressed={choiceOf(question.id) === value} onClick={() => setChoices((previous) => ({ ...previous, [question.id]: value }))}>
                      {t(value === 'add' ? 'draftAdd' : 'draftSkip')}
                    </button>
                  ))}
                </span>
                <Button onClick={() => setEditing(editing === question.id ? null : question.id)}>{t('draftEdit')}</Button>
              </span>
            </div>
            <div className={css.questionBox}>
              <div className={css.questionText} dir="auto"><QuestionContent text={question.text} figures={question.figures} labels={contentLabels} /></div>
              {warningOf(question) && <span className={css.warnText}>{warningOf(question)}</span>}
            </div>
            {editing === question.id ? (
              <QuestionEditor key={question.id} labels={labels} question={question} onSave={(changed) => void saveEdit(question.id, changed)} onCancel={() => setEditing(null)} />
            ) : (
              <DraftAnswer question={question} labels={contentLabels} />
            )}
            <div className={css.pair}>
              <Button disabled={at === 0} onClick={() => { setSelected(at - 1); setEditing(null); }}>{t('pagePrevious')}</Button>
              <Button disabled={at === questions.length - 1} onClick={() => { setSelected(at + 1); setEditing(null); }}>{t('pageNext')}</Button>
            </div>
          </article>
        </div>
      )}
      <DraftActions labels={labels} error={error} busy={busy} adding={adding.length} skipping={skipped.length} onAdd={() => void addPicked()} onDiscard={discardSkipped} />
    </FocusView>
  );
}

interface DraftActionsProps {
  labels: StudyLabels;
  error: string;
  busy: boolean;
  adding: number;
  skipping: number;
  onAdd: () => void;
  onDiscard: () => void;
}

function DraftActions({ labels, error, busy, adding, skipping, onAdd, onDiscard }: DraftActionsProps) {
  const t = useStudyText();
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      {error !== '' && <p className={css.errorText} role="alert">{error}</p>}
      <div className={css.trashNotice}>
        <span role="status">{t('draftCounts', { add: adding, skip: skipping })}</span>
        <span className={css.row}>
          <Button variant="danger" disabled={busy || skipping === 0} onClick={() => setConfirming(true)}>{t('draftDiscardSkipped', { count: skipping })}</Button>
          <Button variant="primary" disabled={busy || adding === 0} onClick={onAdd}>{t('draftAddToBank', { count: adding })}</Button>
        </span>
      </div>
      {confirming && (
        <AppDialog
          open
          onOpenChange={() => setConfirming(false)}
          title={t('draftDiscardTitle', { count: skipping })}
          description={t('draftDiscardText')}
          confirm={{
            label: t('draftDiscard'),
            cancelLabel: labels.cancel,
            onConfirm: () => {
              setConfirming(false);
              onDiscard();
            },
          }}
        />
      )}
    </>
  );
}

interface DraftRailProps {
  questions: ExamBankQuestion[];
  at: number;
  skippedIds: string[];
  warningOf: (question: ExamBankQuestion) => string;
  onSelect: (position: number) => void;
}

// The list beside the open draft: what each one is, and whether it will be added.
function DraftRail({ questions, at, skippedIds, warningOf, onSelect }: DraftRailProps) {
  const t = useStudyText();
  return (
    <nav className={css.rail} aria-label={t('draftList')}>
      {questions.map((entry, position) => {
        const skip = skippedIds.includes(entry.id);
        const warning = skip ? '' : warningOf(entry);
        return (
          <button key={entry.id} type="button" className={css.railItem} aria-current={position === at} onClick={() => onSelect(position)}>
            <span className={skip ? css.skippedRow : undefined} dir="auto">{position + 1}. {entry.text}</span>
            <small className={warning ? css.warnText : css.muted}>{skip ? t('draftSkipped') : warning || t('draftWillAdd')}</small>
          </button>
        );
      })}
    </nav>
  );
}

// What the file gave as the answer. Nothing is tappable here: the review is about keeping the question.
function DraftAnswer({ question, labels }: { question: ExamBankQuestion; labels: { code: string; figure: string } }) {
  const t = useStudyText();
  const key = keyLetters(question);
  if (!question.options) return question.solution ? <div className={css.feedback} dir="auto"><QuestionContent text={question.solution.idealAnswer} labels={labels} /></div> : null;
  return (
    <ul className={`${css.options} ${css.plainList}`}>
      {Object.entries(question.options).map(([letter, text]) => {
        const right = key?.includes(letter) ?? false;
        return (
          <li key={letter} className={`${css.option} ${css.pageOption} ${css.staticOption} ${right ? css.optionRight : ''}`}>
            <b>{letter}</b>
            <span dir="auto"><QuestionContent text={text} inline labels={labels} /></span>
            <span className={css.rubricMark}>{right && <><span aria-hidden="true">✓</span> {t('draftKey')}</>}</span>
          </li>
        );
      })}
    </ul>
  );
}
