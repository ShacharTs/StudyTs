// HomeDashboard component: course syllabus overview, week/topic preview cards,
// and edit mode for managing weeks and topics.

import React, { useMemo, useState, type ComponentProps } from 'react';
import { FolderPlus, Plus } from 'lucide-react';
import type { TopicCatalogEntry, WeekCatalogAPI } from '../../core/courseDataLoader';
import { useTranslation, HUB_TEXT, EXAM_STUDIO_TEXT } from '../../i18n';
import { useCourseRegistry } from '../../core/courseRegistry/CourseRegistryContext';
import { StudyTab } from '../examStudio/StudyTab';
import { useHasExamStudioData } from '../examStudio/useHasExamBanks';
import { WeekSection } from './WeekSection';
import { EntityEditor } from './EntityEditor';
import { useWeekTopicActions, EditingTopic } from './useWeekTopicActions';
import { useCoursePdfExport } from './useCoursePdfExport';
import { CourseHeaderActions } from './CourseHeaderActions';
import { CourseHub } from './CourseHub';
import { CourseAside } from '../designNext/hub/CourseAside';
import { buildSyllabusProgress } from '../designNext/hub/syllabusModel';
import { Banner, Button, EmptyState, PageHeader } from '../designNext/ui';
import { readVisits } from '../../core/shared/visitHistory';
import { useCourseTab } from './useCourseTab';
import { COURSE_TABS, type CourseTab } from '@core/courseTabSignal';
import styles from './HomeDashboard.module.css';
import tabStyles from './CourseTabBar.module.css';

interface CascadeWarningProps {
  weekKey: string;
  label: string;
  deleteLabel: string;
  cancelLabel: string;
  onConfirm: (weekKey: string) => void;
  onCancel: () => void;
}

// Figma: Course Hub "Delete a section with lessons" — a warning Banner with the decision beside it.
const CascadeWarning: React.FC<CascadeWarningProps> = ({ weekKey, label, deleteLabel, cancelLabel, onConfirm, onCancel }) => (
  <Banner
    tone="warning"
    actions={
      <>
        <Button variant="ghost" size="sm" onClick={onCancel}>{cancelLabel}</Button>
        <Button variant="danger" size="sm" onClick={() => onConfirm(weekKey)}>{deleteLabel}</Button>
      </>
    }
  >
    {label.replace('{name}', weekKey)}
  </Banner>
);

interface HomeDashboardModalsProps {
  courseCatalog: Record<string, WeekCatalogAPI>;
  courseId: string;
  editingWeekKey: string | null;
  creatingWeek: boolean;
  editingTopic: EditingTopic | null;
  onSaveWeek: (weekKey: string | null, fields: Record<string, unknown>) => Promise<void>;
  onSaveTopic: (
    weekKey: string,
    section: 'lectures' | 'practice',
    topic: TopicCatalogEntry | null,
    fields: Record<string, unknown>
  ) => Promise<void>;
  onCloseWeekEdit: () => void;
  onCloseWeekCreate: () => void;
  onCloseTopicEdit: () => void;
}

const HomeDashboardModals: React.FC<HomeDashboardModalsProps> = ({
  courseCatalog,
  courseId,
  editingWeekKey,
  creatingWeek,
  editingTopic,
  onSaveWeek,
  onSaveTopic,
  onCloseWeekEdit,
  onCloseWeekCreate,
  onCloseTopicEdit,
}) => {
  const activeWeek = editingWeekKey ? courseCatalog[editingWeekKey] : undefined;

  return (
    <>
      {activeWeek && (
        <EntityEditor
          key="entity-editor-week-edit"
          kind="week"
          initial={{ weekKey: editingWeekKey, title: activeWeek.title }}
          onSave={(fields) => onSaveWeek(editingWeekKey, fields)}
          onClose={onCloseWeekEdit}
        />
      )}
      {creatingWeek && (
        <EntityEditor
          key="entity-editor-week-create"
          kind="week"
          initial={{}}
          onSave={(fields) => onSaveWeek(null, fields)}
          onClose={onCloseWeekCreate}
        />
      )}
      {editingTopic && (
        <EntityEditor
          key="entity-editor-topic-edit"
          kind="topic"
          initial={editingTopic.topic ? (editingTopic.topic as unknown as Record<string, unknown>) : {}}
          courseId={courseId}
          onSave={(fields) => onSaveTopic(editingTopic.weekKey, editingTopic.section, editingTopic.topic, fields)}
          onClose={onCloseTopicEdit}
        />
      )}
    </>
  );
};

interface SyllabusBodyProps {
  error: string | null | undefined;
  cascade: React.ReactNode;
  weekEntries: Array<[string, WeekCatalogAPI]>;
  editMode: boolean;
  onAddWeek: () => void;
  renderWeek: (entry: [string, WeekCatalogAPI], index: number) => React.ReactNode;
  aside: React.ReactNode;
}

// The Syllabus tab: an error or cascade warning on top, then the weeks beside the course aside, or the empty state.
function SyllabusBody({ error, cascade, weekEntries, editMode, onAddWeek, renderWeek, aside }: SyllabusBodyProps) {
  const { val } = useTranslation();
  return (
    <>
      {error && <Banner tone="danger">{error}</Banner>}
      {cascade}
      {weekEntries.length === 0 ? (
        <EmptyState
          icon={FolderPlus}
          title={val(HUB_TEXT.noSectionsTitle)}
          hint={val(HUB_TEXT.noSectionsHint)}
          actions={<Button variant="accent" icon={Plus} onClick={onAddWeek}>{val(HUB_TEXT.addSectionButton)}</Button>}
        />
      ) : (
        <div className={styles.split}>
          <div className={styles.weeks}>
            {weekEntries.map(renderWeek)}
            {editMode && (
              <button type="button" onClick={onAddWeek} className={styles.addWeek}>
                <Plus size={16} aria-hidden="true" />
                <span>{val(HUB_TEXT.addSection)}</span>
              </button>
            )}
          </div>
          {aside}
        </div>
      )}
    </>
  );
}

// Read once per course: the visit history only changes when you open a topic, which leaves this page.
function useCourseVisits(courseId: string) {
  const visits = useMemo(() => (courseId ? readVisits() : []), [courseId]);
  const progress = useMemo(() => buildSyllabusProgress(courseId, visits), [courseId, visits]);
  return { visits, progress };
}

type CascadeProps = Pick<ComponentProps<typeof CascadeWarning>, 'onConfirm' | 'onCancel'>;

// The warning that a section still holds topics, shown while a delete waits for its second confirmation.
function CascadeSlot({ weekKey, onConfirm, onCancel }: { weekKey: string | null } & CascadeProps) {
  const { val } = useTranslation();
  if (!weekKey) return null;
  return <CascadeWarning weekKey={weekKey} label={val(HUB_TEXT.sectionHasTopics)} deleteLabel={val(HUB_TEXT.deleteAnyway)} cancelLabel={val(HUB_TEXT.cancel)} onConfirm={onConfirm} onCancel={onCancel} />;
}

// Study carries a badge for the questions that need review.
function CourseTabs({ tab, attentionCount, onSelect }: { tab: CourseTab; attentionCount: number; onSelect: (tab: CourseTab) => void }) {
  const { val } = useTranslation();
  const labels = { syllabus: EXAM_STUDIO_TEXT.studyTabSyllabus, study: EXAM_STUDIO_TEXT.studyTabStudy };
  return (
    <div className={tabStyles.tabs} role="tablist" aria-label={val(EXAM_STUDIO_TEXT.studyTitle)}>
      {COURSE_TABS.map((name) => (
        <button key={name} type="button" role="tab" id={`course-tab-${name}`} aria-selected={tab === name} className={tabStyles.tab} onClick={() => onSelect(name)}>
          {val(labels[name])}
          {name === 'study' && attentionCount > 0 && <span className={tabStyles.badge}>{attentionCount}</span>}
        </button>
      ))}
    </div>
  );
}

interface HomeDashboardProps {
  onSelectTopic: (topicId: string) => void;
  courseId?: string;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({ onSelectTopic, courseId = '' }) => {
  const { resolveLocalized } = useTranslation();
  const { registry, refreshRegistry } = useCourseRegistry();
  const currentCourse = courseId ? registry[courseId] : undefined;

  const [editMode, setEditMode] = useState(false);
  const [editingWeekKey, setEditingWeekKey] = useState<string | null>(null);
  const [creatingWeek, setCreatingWeek] = useState(false);
  const [editingTopic, setEditingTopic] = useState<EditingTopic | null>(null);

  const {
    actionError,
    confirmingDeleteWeek,
    pendingCascadeWeek,
    setPendingCascadeWeek,
    confirmingDeleteTopicId,
    handleSaveWeek,
    handleDeleteWeekClick,
    handleCascadeConfirm,
    handleSaveTopic,
    handleDeleteTopicClick,
    handleMoveTopic,
  } = useWeekTopicActions(courseId, refreshRegistry, onSelectTopic);

  const pdfExport = useCoursePdfExport(currentCourse ?? { title: '', catalog: {} });
  const shownError = actionError ?? pdfExport.error;

  const studyData = useHasExamStudioData(courseId);
  const { tab, select } = useCourseTab(courseId, true);
  const { visits, progress } = useCourseVisits(courseId);

  if (!currentCourse) {
    return <CourseHub onSelectCourse={() => onSelectTopic('course-home')} />;
  }

  const courseCatalog: Record<string, WeekCatalogAPI> = currentCourse.catalog ?? {};

  const handleEditTopicClick = (weekKey: string, weekData: WeekCatalogAPI, topic: unknown) => {
    const isLecture = weekData.lectures.some((t) => t.id === (topic as TopicCatalogEntry).id);
    setEditingTopic({
      weekKey,
      section: isLecture ? 'lectures' : 'practice',
      topic: topic as TopicCatalogEntry,
    });
  };

  const handleDeleteTopic = (e: React.MouseEvent, weekKey: string, weekData: WeekCatalogAPI, topicId: string) => {
    const section = weekData.lectures.some((l) => l.id === topicId) ? 'lectures' : 'practice';
    handleDeleteTopicClick(e, weekKey, section, topicId);
  };

  const weekEntries = Object.entries(courseCatalog);

  return (
    <div className={styles.root}>
      <PageHeader
        title={resolveLocalized(currentCourse.title)}
        summary={resolveLocalized(currentCourse.subtitle)}
        actions={tab !== 'syllabus' ? undefined : (
          <CourseHeaderActions
            editMode={editMode}
            onToggleEdit={() => setEditMode((prev) => !prev)}
            exportProgress={pdfExport.progress}
            onExportPdf={() => void pdfExport.exportPdf()}
          />
        )}
      />

      <CourseTabs tab={tab} attentionCount={studyData.attentionCount} onSelect={select} />

      {tab === 'study' && <StudyTab courseId={courseId} />}
      {tab === 'syllabus' && (
        <SyllabusBody
          error={shownError}
          cascade={<CascadeSlot weekKey={pendingCascadeWeek} onConfirm={handleCascadeConfirm} onCancel={() => setPendingCascadeWeek(null)} />}
          weekEntries={weekEntries}
          editMode={editMode}
          onAddWeek={() => setCreatingWeek(true)}
          renderWeek={([weekKey, weekData]) => (
            <WeekSection
              key={weekKey}
              weekKey={weekKey}
              weekData={weekData}
              progress={progress}
              editMode={editMode}
              confirmingDeleteWeek={confirmingDeleteWeek === weekKey}
              confirmingDeleteTopicId={confirmingDeleteTopicId}
              onSelectTopic={onSelectTopic}
              onEditWeek={() => setEditingWeekKey(weekKey)}
              onDeleteWeekClick={(e) => handleDeleteWeekClick(e, weekKey)}
              onAddTopic={(section) => setEditingTopic({ weekKey, section, topic: null })}
              onEditTopic={(topic) => handleEditTopicClick(weekKey, weekData, topic)}
              onDeleteTopicClick={(e, topicId) => handleDeleteTopic(e, weekKey, weekData, topicId)}
              onMoveTopic={(topicId, section, toIndex) => handleMoveTopic(weekKey, section, topicId, toIndex)}
              onExportWeek={editMode ? undefined : () => void pdfExport.exportPdf(weekKey)}
              exportBusy={Boolean(pdfExport.progress)}
              resolveLocalized={resolveLocalized}
            />
          )}
          aside={(
            <CourseAside
              course={currentCourse}
              visits={visits}
              progress={progress}
              needsReview={studyData.attentionCount}
              onOpenTopic={onSelectTopic}
              onOpenStudy={() => select('study')}
            />
          )}
        />
      )}

      <HomeDashboardModals
        courseCatalog={courseCatalog}
        courseId={courseId}
        editingWeekKey={editingWeekKey}
        creatingWeek={creatingWeek}
        editingTopic={editingTopic}
        onSaveWeek={handleSaveWeek}
        onSaveTopic={handleSaveTopic}
        onCloseWeekEdit={() => setEditingWeekKey(null)}
        onCloseWeekCreate={() => setCreatingWeek(false)}
        onCloseTopicEdit={() => setEditingTopic(null)}
      />
    </div>
  );
};
