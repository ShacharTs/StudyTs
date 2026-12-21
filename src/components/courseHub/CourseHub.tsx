/**
 * CourseHub: the Lobby. Figma page "02 Lobby", frame "B · Chosen": page header, the pick-up band (ContinueHero +
 * ResumeCards), the course table with its drop row, and the recent topics list.
 */

import React, { useState, useRef, useEffect, useMemo, useCallback, type ComponentProps } from 'react';
import { Download, FolderOpen, Plus, Upload } from 'lucide-react';
import { useTranslation, HUB_TEXT } from '../../i18n';
import { useCourseRegistry } from '../../core/courseRegistry/CourseRegistryContext';
import { readVisits } from '../../core/shared/visitHistory';
import { EntityEditor } from './EntityEditor';
import { postCourseAction } from './postCourseAction';
import styles from './CourseHub.module.css';
import { UpdatePrompt } from '../shell/UpdatePrompt';
import { ImportArchiveDialog } from './ImportArchiveDialog';
import { rememberCourseTab } from './useCourseTab';
import { Button, EmptyState, PageHeader, SectionHeader } from '../designNext/ui';
import { buildLobbyRows } from '../designNext/hub/lobbyModel';
import { buildLobbyPickUp } from '../designNext/hub/lobbyPickUpModel';
import { useUncheckedAiByCourse } from '../designNext/hub/attentionModel';
import { fillText } from '../designNext/hub/fillText';
import { LobbyPickUp, RecentList } from '../designNext/hub/LobbyPickUp';
import { CourseTable } from '../designNext/hub/CourseTable';
import { openPalette } from '../designNext/shell/paletteStore';
import { greetingKind } from './greeting';
import { isMac } from '@core/shared/keyboardTargets';


interface CourseHubProps {
  onSelectCourse: (courseId: string) => void;
  /** Opens a topic in any course (Resume, Recent). Without it, the course page opens instead. */
  onOpenTopic?: (courseId: string, topicId: string) => void;
}

// Rows, pick-up band and summary for the lobby, from the registry, the visit history and the exam banks.
function useLobbyData() {
  const { val, resolveLocalized } = useTranslation();
  const { registry } = useCourseRegistry();
  const attention = useUncheckedAiByCourse();
  // Opening a topic leaves the lobby, so the history cannot change while it is shown: read it once.
  const [visits] = useState(readVisits);
  const rows = useMemo(
    () => buildLobbyRows(registry, visits, attention, resolveLocalized),
    [registry, visits, attention, resolveLocalized],
  );
  const pickUp = useMemo(() => buildLobbyPickUp(registry, visits, attention, resolveLocalized), [registry, visits, attention, resolveLocalized]);
  const topics = rows.reduce((n, row) => n + row.topicTotal, 0);
  const summary = rows.length === 0 ? val(HUB_TEXT.lobbySummaryEmpty) : fillText(val(HUB_TEXT.lobbySummary), { courses: rows.length, topics });
  return { rows, pickUp, summary };
}

// Ctrl/Cmd N = New course, as the drop row's badge says. Off while a dialog is open.
function useNewCourseShortcut(enabled: boolean, onNew: () => void) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'n') return;
      e.preventDefault();
      onNew();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, onNew]);
}

// The confirm state stays until Confirm, Cancel, Escape or a click/focus outside the confirm zone.
// A timer here would race a deliberate click, so the state is dismissed by user intent only.
function useDismissDeleteConfirm(confirmingId: string | null, dismiss: () => void) {
  useEffect(() => {
    if (confirmingId === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    const onOutside = (e: Event) => {
      const target = e.target;
      if (target instanceof Element && target.closest('[data-delete-confirm]')) return;
      dismiss();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dismiss only clears the id this effect already depends on
  }, [confirmingId]);
}

// The request body for saving a course: an update of an existing one, or a create with default look.
function saveCourseBody(courseId: string | null, fields: Record<string, unknown>) {
  if (courseId) return { action: 'update', id: courseId, course: fields };
  return { action: 'create', id: fields.id, course: { color: '#0ea5e9', accent: '#06b6d4', icon: 'Layers', ...fields } };
}

type RecentVisits = ComponentProps<typeof RecentList>['visits'];

// The recently opened topics next to the course table, when there are any.
function RecentSection({ recent, onOpenTopic }: { recent: RecentVisits; onOpenTopic: (courseId: string, topicId: string) => void }) {
  const { val } = useTranslation();
  if (recent.length === 0) return null;
  return (
    <section className={styles.recent} aria-labelledby="lobby-recent">
      <SectionHeader
        id="lobby-recent"
        title={val(HUB_TEXT.lobbyRecent)}
        count={recent.length}
        action={<Button variant="ghost" size="sm" onClick={openPalette}>{val(HUB_TEXT.lobbyViewAll)}</Button>}
      />
      <RecentList visits={recent} onOpenTopic={onOpenTopic} />
    </section>
  );
}

interface CourseDialogsProps {
  editingCourseId: string | null;
  creatingCourse: boolean;
  archiveFile: File | null;
  registry: ReturnType<typeof useCourseRegistry>['registry'];
  onSave: (courseId: string | null, fields: Record<string, unknown>) => Promise<void>;
  onCloseEdit: () => void;
  onCloseCreate: () => void;
  onCloseArchive: () => void;
  onImported: () => void;
}

// The three dialogs the hub opens: edit a course, create one, import an archive. At most one is open at a time.
function CourseDialogs({ editingCourseId, creatingCourse, archiveFile, registry, onSave, onCloseEdit, onCloseCreate, onCloseArchive, onImported }: CourseDialogsProps) {
  return (
    <>
      {editingCourseId && (
        <EntityEditor
          key="entity-editor-course-edit"
          kind="course"
          initial={registry[editingCourseId] as unknown as Record<string, unknown>}
          onSave={(fields) => onSave(editingCourseId, fields)}
          onClose={onCloseEdit}
        />
      )}
      {creatingCourse && <EntityEditor key="entity-editor-course-create" kind="course" initial={{}} onSave={(fields) => onSave(null, fields)} onClose={onCloseCreate} />}
      {archiveFile && <ImportArchiveDialog file={archiveFile} onClose={onCloseArchive} onImported={onImported} />}
    </>
  );
}

export const CourseHub: React.FC<CourseHubProps> = ({ onSelectCourse, onOpenTopic }) => {
  const { val } = useTranslation();
  const { registry, refreshRegistry } = useCourseRegistry();
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedArchiveFile, setSelectedArchiveFile] = useState<File | null>(null);
  const archiveInputRef = useRef<HTMLInputElement>(null);

  const handleSaveCourse = (courseId: string | null, fields: Record<string, unknown>): Promise<void> => {
    const body = saveCourseBody(courseId, fields);
    return postCourseAction(body).then(() => refreshRegistry());
  };

  const handleExportFilesClick = (courseId: string) => {
    window.location.href = `/api/transfer/export-files?courses=${courseId}`;
  };

  const handleExportClick = (courseId: string) => {
    window.location.href = `/api/transfer/export?courses=${courseId}`;
  };

  useDismissDeleteConfirm(confirmingDeleteId, () => setConfirmingDeleteId(null));

  const handleDeleteClick = (courseId: string) => {
    if (confirmingDeleteId !== courseId) {
      setConfirmingDeleteId(courseId);
      return;
    }
    setConfirmingDeleteId(null);
    postCourseAction({ action: 'delete', id: courseId })
      .then(() => refreshRegistry())
      .catch((err: Error) => setActionError(err.message));
  };

  const { rows, pickUp, summary } = useLobbyData();

  const openTopic = (courseId: string, topicId: string) => (onOpenTopic ? onOpenTopic(courseId, topicId) : onSelectCourse(courseId));
  const openStudy = (courseId: string) => {
    rememberCourseTab(courseId, 'study');
    onSelectCourse(courseId);
  };

  const startNewCourse = useCallback(() => setCreatingCourse(true), []);
  useNewCourseShortcut(!editingCourseId && !creatingCourse && !selectedArchiveFile, startNewCourse);

  return (
    <div className={styles.hub}>
      <input
        type="file"
        ref={archiveInputRef}
        accept=".zip,application/zip"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setSelectedArchiveFile(f);
          e.target.value = '';
        }}
      />
      <PageHeader
        title={val(HUB_TEXT[greetingKind(new Date().getHours())])}
        summary={summary}
        actions={
          <>
            <Button variant="ghost" icon={Upload} onClick={() => archiveInputRef.current?.click()}>
              {val(HUB_TEXT.importArchiveTitle)}
            </Button>
            {rows.length > 0 && (
              // One local ZIP with every course, its question banks and Studio sounds; Import reads it back on another computer.
              <Button variant="ghost" icon={Download} title={val(HUB_TEXT.exportEverythingHint)} onClick={() => { window.location.href = '/api/transfer/export?all=1'; }}>
                {val(HUB_TEXT.exportEverything)}
              </Button>
            )}
            <Button variant="secondary" icon={Plus} onClick={() => setCreatingCourse(true)}>
              {val(HUB_TEXT.newCourse)}
            </Button>
          </>
        }
      >
        <UpdatePrompt />
      </PageHeader>

      {actionError && <div className={styles.error} role="alert">{actionError}</div>}

      {rows.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title={val(HUB_TEXT.noCoursesTitle)}
          hint={val(HUB_TEXT.noCoursesHint)}
          actions={
            <Button variant="accent" size="sm" icon={Plus} onClick={() => setCreatingCourse(true)}>
              {val(HUB_TEXT.newCourse)}
            </Button>
          }
        />
      ) : (
        <>
          <LobbyPickUp pickUp={pickUp} onOpenTopic={openTopic} onOpenCourse={onSelectCourse} onOpenStudy={openStudy} />
          <div className={styles.split}>
            <section className={styles.courses} aria-labelledby="lobby-courses">
              <SectionHeader id="lobby-courses" title={val(HUB_TEXT.coursesTitle)} count={rows.length} />
              <CourseTable
                rows={rows}
                currentCourseId={pickUp.hero?.courseId}
                confirmingDeleteId={confirmingDeleteId}
                shortcut={isMac() ? '⌘ N' : 'Ctrl N'}
                onOpenCourse={onSelectCourse}
                onResume={openTopic}
                onEdit={setEditingCourseId}
                onExport={handleExportClick}
                onExportFiles={handleExportFilesClick}
                onDeleteClick={handleDeleteClick}
                onCancelDelete={() => setConfirmingDeleteId(null)}
                onNewCourse={() => setCreatingCourse(true)}
                onDropArchive={setSelectedArchiveFile}
              />
            </section>
            <RecentSection recent={pickUp.recent} onOpenTopic={openTopic} />
          </div>
        </>
      )}

      <CourseDialogs
        editingCourseId={editingCourseId}
        creatingCourse={creatingCourse}
        archiveFile={selectedArchiveFile}
        registry={registry}
        onSave={handleSaveCourse}
        onCloseEdit={() => setEditingCourseId(null)}
        onCloseCreate={() => setCreatingCourse(false)}
        onCloseArchive={() => setSelectedArchiveFile(null)}
        onImported={() => {
          setSelectedArchiveFile(null);
          refreshRegistry();
        }}
      />
    </div>
  );
};
