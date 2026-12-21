/** The course's Study tab: the four views, the session runner and the dialogs. Data and card actions come from useExamStudio; settings from useStudySettings. */
import { useContext } from 'react';
import { CourseRegistryContext } from '@core/courseRegistry/CourseRegistryContext';
import { useTranslation } from '@i18n';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ClearScope, TrackingLevel } from '@core/shared/examBank';
import { AddSourcesDialog } from './sources/AddSourcesDialog';
import { AddQuestions } from './drafts/AddQuestions';
import type { TypedQuestion } from './drafts/addDrafts';
import { SourcesPanel, type SourceRow } from './sources/SourcesPanel';
import { useSourceImport, loadHiddenSlugs, saveHiddenSlugs } from './sources/useSourceImport';
import { useExamStudio } from './useExamStudio';
import type { ExamStudioFailure } from './shared/examStudioErrors';
import {
  cancelAnswerFill,
  fillStatusOf,
  markAnswerFillRefreshed,
  shouldAutoFill, canAiGrade,
  startAnswerFill,
  useAnswerFailures,
  useAnswerFill,
  solveOneAnswer,
} from './bank/answerFill';
import { useStudySettings } from './useStudySettings';
import { useStudyLabels } from './shared/studyLabels';
import { postTypedQuestions, uploadPicture, clearStudyHistory, hasAiConnection, patchMarks, type ExamBankListItem, type StudySettingsPatch } from './shared/examStudioApi';
import { diffQuestionPatch, itemKey, readinessOf, type QuestionDraft, type StudyItem } from './shared/studyModel';
import { markCounts, pickSession } from './shared/sessionModel';
import { DraftReview } from './drafts/DraftReview';
import type { MarkPatch } from '@core/shared/examBank';
import { StudyOverview, type SessionRequest } from './session/StudyOverview';
import { RedoList, type RedoListType } from './session/RedoList';
import { QuestionBank, type BankFilter } from './bank/QuestionBank';
import { QuestionTrash } from './bank/QuestionTrash';
import { BackupPanel } from './bank/BackupPanel';
import { useBankChanges } from './bank/useBankChanges';
import { TrashNotice } from './bank/TrashNotice';
import { StudySettingsDialog } from './StudySettingsDialog';
import { SessionRunner } from './session/SessionRunner';
import type { KeptMark } from './session/SessionSummary';
import { useStudyText } from './shared/studyLabels';
import { StudyDetail } from '../designNext/study/StudyDetail';
import css from './StudyTab.module.css';
import { Button } from '../designNext/ui';
import { StudyBar } from './StudyBar';
import type { StudyViewKey } from './studyViews';
import ui from './shared/session.module.css';
import { EmptyStudy, RemoveSourceConfirm, ServerNotice } from './EmptyStudy';
import { addAskedByAddress, fillErrorOf, pageErrorText, rereadOutcome, statusTextFor, viewFromAddress, writeViewToAddress } from './studyTabText';
import { areaLog } from '../../core/logger';

const examsLog = areaLog('exams');

export interface StudyTabProps {
  courseId: string;
}

interface Session {
  items: StudyItem[];
  mock: boolean;
  tracking: TrackingLevel;
}

function useCourseTitle(courseId: string): string | undefined {
  const registry = useContext(CourseRegistryContext)?.registry;
  const { resolveLocalized } = useTranslation();
  return registry?.[courseId]?.title ? resolveLocalized(registry[courseId].title) : undefined;
}

// null until the server answers; a vault-only key is only visible there.
function useAiConnection(courseId: string, answerSource: unknown): boolean | null {
  const [connection, setConnection] = useState<boolean | null>(null);
  useEffect(() => {
    let current = true;
    void hasAiConnection().then((value) => {
      if (current) setConnection(value);
    });
    return () => void (current = false);
  }, [courseId, answerSource]);
  return connection;
}

// Hidden sources kept in this browser's storage move to the course settings once, so none reappear.
function useMoveHiddenSources(
  courseId: string,
  settingsLoaded: boolean,
  settings: ReturnType<typeof useStudySettings>['settings'],
  saveSettings: ReturnType<typeof useStudySettings>['save'],
) {
  useEffect(() => {
    if (!settingsLoaded) return;
    const old = loadHiddenSlugs(courseId);
    if (old.length === 0 || settings.hiddenSources.length > 0) return;
    saveSettings({ ...settings, hiddenSources: old }).then(
      // The browser copy goes only once the server shows it kept the list; an older server drops it.
      (stored) => {
        if (stored.hiddenSources.length > 0) saveHiddenSlugs(courseId, []);
      },
      (error: unknown) => examsLog.warn('Moving hidden sources into the course settings failed; it is tried again next time', undefined, error),
    );
  }, [courseId, settingsLoaded, settings, saveSettings]);
}

export function StudyTab({ courseId }: StudyTabProps) {
  const labels = useStudyLabels();
  const courseTitle = useCourseTitle(courseId);
  const t = useStudyText();
  const { state, actions } = useExamStudio({ courseId });
  const { settings, loaded: settingsLoaded, loadFailed, save: saveSettings } = useStudySettings(courseId);

  const [view, setView] = useState<StudyViewKey>(viewFromAddress);
  const [bankFilter, setBankFilter] = useState<BankFilter>('all');
  // The source the bank opens on, when it is opened from a row in Sources.
  const [bankSource, setBankSource] = useState('');
  // The question the bank opens on, when it is opened from the Redo list.
  const [bankOpenKey, setBankOpenKey] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addingQuestions, setAddingQuestions] = useState(addAskedByAddress);
  // Removing deletes the source file and its answers, so it waits for a confirm.
  const [removingSlug, setRemovingSlug] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  // The server's own auto solve during import is off: the client fills answers below, so the same questions are not paid for twice.
  // A changed bank must be fetched again; a plain refresh would keep the copy from before the reading.
  const { reloadBanks, refresh } = actions;
  const onSettled = useCallback((slug?: string) => void (slug ? reloadBanks([slug]) : refresh()), [reloadBanks, refresh]);
  const imports = useSourceImport({ courseId, autoSolve: false, onSettled });
  const answerFill = useAnswerFill(courseId);
  const answerFailures = useAnswerFailures(courseId);
  const jobsBusy = imports.jobs.some((job) => job.status === 'queued' || job.status === 'reading');
  const readyCount = imports.jobs.filter((job) => job.status === 'ready').length;
  // A finished import or read again asks for a fill; it waits until the queue is empty so one run covers the whole batch.
  // Starts pending: banks imported in an earlier session never bump readyCount, so the first open must queue the fill too.
  const fillPending = useRef(true);
  const seenReady = useRef(0);
  const hidden = settings.hiddenSources;

  const connection = useAiConnection(courseId, settings.answerSource);
  useEffect(() => {
    if (readyCount > seenReady.current) fillPending.current = true;
    seenReady.current = readyCount;
    if (!fillPending.current || jobsBusy || !settingsLoaded || connection === null) return;
    fillPending.current = false;
    if (shouldAutoFill(settings, connection)) startAnswerFill(courseId, hidden);
  }, [readyCount, jobsBusy, settings, settingsLoaded, connection, courseId, hidden]);
  // A finished run changed answers in the server, so the banks reload once; the flag keeps a remount from reloading again.
  useEffect(() => {
    if (answerFill.kind !== 'finished' || answerFill.refreshed) return;
    markAnswerFillRefreshed(courseId);
    void refresh();
  }, [answerFill, courseId, refresh]);
  useMoveHiddenSources(courseId, settingsLoaded, settings, saveSettings);

  const manualName = t('manualSource');
  const sourceName = useCallback((source: { type: string; filename: string }) => (source.type === 'manual' ? manualName : source.filename), [manualName]);
  // A hidden source's questions leave the study views entirely, so the counts follow the list.
  const items = useMemo<StudyItem[]>(
    () => state.loadedBanks
      .filter(({ slug }) => !hidden.includes(slug))
      .flatMap(({ slug, bank }) => {
        const bankFilename = sourceName(bank.source);
        return bank.questions.map((question) => ({ slug, bankFilename, question }));
      }),
    [state.loadedBanks, hidden, sourceName],
  );

  const readableBanks = state.banks.filter((entry): entry is ExamBankListItem => 'source' in entry);
  const hasItems = items.length > 0;
  const serverIsOld = readableBanks.some((entry) => entry.hasSource === undefined);
  const hasSources = readableBanks.length > 0 || imports.jobs.length > 0;
  const redoCount = useMemo(() => markCounts(items, settings.tracking, new Date()).redo, [items, settings.tracking]);

  const showView = (next: StudyViewKey) => {
    if (next !== 'bank') {
      setBankSource('');
      setBankOpenKey(null);
    }
    bankChanges.clearJustDeleted();
    setView(next);
    setPageError(null);
    writeViewToAddress(next);
  };

  // Every save goes through here so a failure reaches the page line and a success is known to the caller.
  const runSave = async (task: Promise<ExamStudioFailure | null>): Promise<boolean> => {
    const failure = await task;
    setPageError(failure ? labels.errorGeneric : null);
    return failure === null;
  };

  const changeSettings = (next: StudySettingsPatch) => {
    if (next.fillMissingAnswers === 'off') cancelAnswerFill(courseId);
    saveSettings(next).catch(() => setPageError(labels.errorGeneric));
  };

  const mark = (item: StudyItem, patch: MarkPatch) => {
    // Don't track promises that nothing is saved, outside a session too.
    if (settings.tracking === 'off') return setPageError(t('trackingOffBlocked'));
    setPageError(null);
    patchMarks(item.slug, item.question.id, patch)
      .then(() => actions.reloadBanks([item.slug]))
      .catch((error: unknown) => {
        examsLog.warn('Saving a mark failed', undefined, error);
        setPageError(labels.errorGeneric);
      });
  };

  const bankChanges = useBankChanges({
    tracking: settings.tracking,
    reloadBanks: actions.reloadBanks,
    setError: setPageError,
    errorText: labels.errorGeneric,
    trackingOffText: t('trackingOffBlocked'),
  });
  // Nothing may point at the question once it is gone.
  const deleteOne = (item: StudyItem) => {
    if (bankOpenKey === itemKey(item)) setBankOpenKey(null);
    bankChanges.deleteOne(item);
  };

  const start = (request: SessionRequest) => {
    const picked = pickSession(items, request.type, {
      count: request.count, tracking: request.tracking,
      showDueDates: settings.showDueDates, examDate: settings.examDate, now: new Date(), seed: request.seed,
    });
    if (picked.length === 0) return setPageError(t('sessionEmpty'));
    setPageError(null);
    setSession({ items: picked, mock: request.type === 'mock', tracking: request.tracking });
  };

  // Leaving the runner reloads the session's banks, so the counts show what was saved.
  const endSession = () => {
    const slugs = [...new Set(session?.items.map((item) => item.slug) ?? [])];
    setSession(null);
    void actions.reloadBanks(slugs);
  };

  const keepMarks = async (marks: KeptMark[]) => {
    await Promise.all(marks.map(({ slug, questionId, patch }) => patchMarks(slug, questionId, patch)));
    await saveSettings({ ...settings, tracking: 'marks', showDueDates: false });
  };

  const addTyped = async (drafts: TypedQuestion[]): Promise<number> => {
    const { slug, added } = await postTypedQuestions(courseId, drafts);
    await actions.reloadBanks([slug]);
    return added;
  };
  const upload = useCallback((file: File) => uploadPicture(courseId, file), [courseId]);

  const clearHistory = async (scope: ClearScope) => {
    await clearStudyHistory(courseId, scope);
    await actions.reloadBanks();
  };

  // "Ask AI" and "Try again" both ask for one answer; the solve records an unusable reply, so the card can say so.
  const askAi = (item: StudyItem) => {
    setPageError(null);
    void solveOneAnswer(courseId, item.slug, item.question.id)
      .catch(() => setPageError(labels.errorGeneric))
      .finally(() => void actions.refresh());
  };

  // A save with no changes just closes the editor, so no empty request is sent.
  const saveEdit = (item: StudyItem, draft: QuestionDraft) => {
    const patch = diffQuestionPatch(item.question, draft);
    if (Object.keys(patch).length === 0) {
      setEditingKey(null);
      return;
    }
    void runSave(actions.updateQuestion(item.slug, item.question.id, patch)).then((ok) => {
      if (ok) {
        setEditingKey(null);
        setSavedKey(itemKey(item));
      }
    });
  };

  const busySlugs = new Set(imports.jobs.flatMap((job) => (job.slug && job.status !== 'ready' && job.status !== 'failed' ? [job.slug] : [])));
  const sourceRows: SourceRow[] = readableBanks.map((entry) => ({
    slug: entry.slug,
    name: sourceName(entry.source),
    questionCount: entry.questionCount,
    importedAt: entry.source.importedAt,
    reading: busySlugs.has(entry.slug),
    hidden: hidden.includes(entry.slug),
    canReread: entry.hasSource !== false,
    hasPdf: entry.hasSource === true,
    outcome: rereadOutcome(imports.jobs.filter((job) => job.kind === 'reread' && job.slug === entry.slug).at(-1), t, labels),
  }));
  const pendingImports = imports.jobs.filter((job) => job.kind === 'import' && job.status !== 'ready');
  const countOf = (slug: string) => readableBanks.find((entry) => entry.slug === slug)?.questionCount;
  const toggleHidden = (slug: string) =>
    changeSettings({ ...settings, hiddenSources: hidden.includes(slug) ? hidden.filter((value) => value !== slug) : [...hidden, slug] });

  // Unknown counts as connected, so the status line does not flash "No AI connection" while the server answers.
  const connected = connection !== false;
  const errorText = pageErrorText(pageError, fillErrorOf(labels, answerFill), loadFailed, labels.errorGeneric);
  const fillStatus = statusTextFor(labels, fillStatusOf(settings, readinessOf(items).uncheckedAi, connected, answerFill));
  const addButton = <Button variant="accent" onClick={() => setAddingQuestions(true)}>{t('shellAdd')}</Button>;
  // A restore may add or rewrite any bank of the course, so the list and every bank are read again.
  const backup = (restoreOnly: boolean) => (
    <BackupPanel courseId={courseId} restoreOnly={restoreOnly} onRestored={() => void actions.refresh().then(() => actions.reloadBanks())} />
  );
  const empty = <EmptyStudy labels={labels} addButton={addButton} restore={backup(true)} offerRestore={!hasSources} />;

  const sourcesView = (
    <div className={ui.stack}>
      {fillStatus && <p className={ui.muted} role="status">{fillStatus}</p>}
      <SourcesPanel
        labels={labels}
        rows={sourceRows}
        pending={pendingImports}
        onToggleHidden={toggleHidden}
        onRead={(slug) => {
          const bank = readableBanks.find((entry) => entry.slug === slug);
          if (bank) imports.reread(slug, bank.source.filename);
        }}
        onRemove={(slug) => setRemovingSlug(slug)}
        onShowQuestions={(name) => {
          setBankSource(name);
          setBankFilter('all');
          showView('bank');
        }}
      />
    </div>
  );

  // In the bar, so the trash stays reachable when every question has been deleted.
  const trashButton = (
    <QuestionTrash
      courseId={courseId}
      version={bankChanges.trashVersion}
      now={new Date()}
      sourceName={sourceName}
      onRestored={(slug) => {
        // An Undo left on screen would now point at a question that is already back.
        bankChanges.clearJustDeleted();
        void actions.reloadBanks([slug]);
      }}
    />
  );

  const withNotice = (content: ReactNode) => (
    <div className={ui.stack}>
      {content}
      <TrashNotice
        deleted={bankChanges.justDeleted}
        onRestored={(slugs) => {
          bankChanges.trashChanged();
          void actions.reloadBanks(slugs);
        }}
      />
    </div>
  );

  const body = () => {
    if (view === 'sources') return sourcesView;
    if (!hasItems) return view === 'bank' ? withNotice(empty) : empty;
    if (view === 'redo') {
      return <RedoList items={items} onMark={mark} onOpen={(item) => {
        setBankOpenKey(itemKey(item));
        setBankFilter('all');
        showView('bank');
      }} onStart={(type: RedoListType) => start({ type, count: items.length, tracking: settings.tracking, seed: Date.now() })} />;
    }
    if (view === 'bank') {
      return withNotice(
        <QuestionBank
          items={items}
          filter={bankFilter}
          initialSource={bankSource}
          initialOpenKey={bankOpenKey}
          onFilter={setBankFilter}
          onMark={mark}
          onDelete={deleteOne}
          onMarkMany={(picked, patch) => void bankChanges.markMany(picked, patch)}
          onDeleteMany={(picked) => void bankChanges.deleteMany(picked)}
          renderAnswer={(item, hideOptions) => (
            <StudyDetail
              hideText hideOptions={hideOptions}
              labels={labels}
              item={item}
              editing={editingKey === itemKey(item)}
              saved={savedKey === itemKey(item)}
              fill={answerFill}
              failed={answerFailures.has(itemKey(item))}
              canAsk={connection === true}
              onAccept={() => void runSave(actions.updateQuestion(item.slug, item.question.id, { answerChecked: true }))}
              onEdit={() => {
                setSavedKey(null);
                setEditingKey(itemKey(item));
              }}
              onAsk={() => askAi(item)}
              onSave={(draft) => saveEdit(item, draft)}
              onCancel={() => setEditingKey(null)}
              onUpload={upload}
            />
          )}
        />
      );
    }
    return (
      <StudyOverview
        items={items}
        settings={settings}
        now={new Date()}
        onStart={start}
        onShowBank={(filter) => {
          setBankFilter(filter);
          showView('bank');
        }}
      />
    );
  };

  return (
    <section className={css.study} aria-label={labels.title}>
      {removingSlug !== null && (
        <RemoveSourceConfirm
          labels={labels}
          bank={readableBanks.find((entry) => entry.slug === removingSlug)}
          onCancel={() => setRemovingSlug(null)}
          onConfirm={() => {
            const slug = removingSlug;
            setRemovingSlug(null);
            void actions.removeBank(slug);
          }}
        />
      )}
      {/* Figma shows the bar on the empty course too, so Add questions and Settings stay in one place. */}
      <StudyBar view={view} redoCount={redoCount} onView={showView} onAdd={() => setAddingQuestions(true)} onSettings={() => setSettingsOpen(true)} trash={trashButton} />

      <ServerNotice old={serverIsOld} />
      {errorText !== null && <p className={css.errorLine} role="alert">{errorText}</p>}

      <DraftReview courseId={courseId} labels={labels} version={`${readyCount}:${readableBanks.length}`} onAdded={(slug) => void actions.reloadBanks([slug]).then(() => { if (shouldAutoFill(settings, connection === true)) startAnswerFill(courseId, hidden); })} />
      {hasSources ? body() : empty}

      {session && (
        <SessionRunner
          items={session.items}
          courseTitle={courseTitle}
          mock={session.mock} aiGrading={canAiGrade(connection, settings.answerSource)}
          tracking={session.tracking}
          onExit={endSession}
          onOpenRedo={() => {
            endSession();
            showView('redo');
          }}
          onKeepMarks={keepMarks}
        />
      )}
      {settingsOpen && (
        <StudySettingsDialog
          settings={settings}
          connected={connected}
          onSave={changeSettings}
          onClear={clearHistory}
          onClose={() => setSettingsOpen(false)}
          backup={backup(false)}
        />
      )}
      {addingQuestions && (
        <AddQuestions
          existingTexts={items.map((item) => item.question.text)}
          onSave={addTyped}
          onChoosePdf={() => {
            setAddingQuestions(false);
            setAddOpen(true);
          }}
          onOpenBank={() => {
            setAddingQuestions(false);
            showView('bank');
          }}
          onClose={() => setAddingQuestions(false)}
          onUpload={upload}
        />
      )}

      <AddSourcesDialog
        open={addOpen}
        labels={labels}
        jobs={imports.jobs}
        countOf={countOf}
        onClose={() => setAddOpen(false)}
        onFiles={imports.enqueueFiles}
      />
    </section>
  );
}
