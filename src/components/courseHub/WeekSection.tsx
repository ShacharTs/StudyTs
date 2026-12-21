/**
 * One week of the syllabus. Figma: 01.7 Course & Lobby / WeekGroupHeader + TopicRow (Course Hub B).
 * A collapsible header (chevron, week code, title, counts, how many topics you opened, export) over dense topic rows.
 * Owns only display and collapse; all POSTing and editor-panel state live in HomeDashboard.tsx.
 */

import React, { useState } from 'react';
import { ChevronRight, FileDown, Pencil, Trash2, Plus } from 'lucide-react';
import { useTranslation, HUB_TEXT, HOME_TEXT } from '@i18n';
import type { WeekSectionViewModel, TopicCardViewModel } from './topicCardViewModels';
import type { WeekCatalogAPI, TopicCatalogEntry } from '../../core/courseDataLoader';
import { EMPTY_PROGRESS, type SyllabusProgress } from '../designNext/hub/syllabusModel';
import { Button, IconButton } from '../designNext/ui';
import { TopicRow } from './TopicRow';
import styles from './WeekSection.module.css';

type Topic = TopicCatalogEntry | TopicCardViewModel;
type Section = 'lectures' | 'practice';

interface TopicGroupProps {
  topics: Topic[];
  editMode: boolean;
  confirmingDeleteTopicId: string | null;
  progress: SyllabusProgress;
  onSelectTopic: (topicId: string) => void;
  onAddTopic: (section: Section) => void;
  onEditTopic: (topic: Topic) => void;
  onDeleteTopicClick: (e: React.MouseEvent, topicId: string) => void;
  /** Topic order is per section, so a topic only moves among the ids of its own section. */
  sectionIds: string[][];
  onMoveTopic?: (topicId: string, section: Section, toIndex: number) => void;
  resolveLocalized: (value?: unknown) => string;
  /** Which section the edit-mode add button creates in. */
  section?: Section;
}

const numberOf = (section: Section, index: number) => (section === 'practice' ? `P${index + 1}` : String(index + 1).padStart(2, '0'));

function TopicGroup(props: TopicGroupProps) {
  const { topics, editMode, onAddTopic, sectionIds, onMoveTopic, progress, section = 'lectures' } = props;
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const { val } = useTranslation();
  if (topics.length === 0 && !editMode) return null;

  const sectionOf = (topicId: string) => sectionIds.findIndex((ids) => ids.includes(topicId));
  const moveTo = (topicId: string, toId: string) => {
    const sectionIndex = sectionOf(topicId);
    if (sectionIndex < 0 || sectionIndex !== sectionOf(toId) || topicId === toId) return;
    onMoveTopic?.(topicId, sectionIndex === 0 ? 'lectures' : 'practice', sectionIds[sectionIndex].indexOf(toId));
  };
  const dragProps = (topicId: string): React.HTMLAttributes<HTMLDivElement> => ({
    draggable: true,
    onDragStart: () => setDraggingId(topicId),
    onDragEnd: () => setDraggingId(null),
    onDragOver: (e) => e.preventDefault(),
    onDrop: () => draggingId && moveTo(draggingId, topicId),
  });

  return (
    <div className={styles.rows}>
      {topics.map((topic, index) => (
        <TopicRow
          key={topic.id}
          topic={topic}
          number={numberOf(section, index)}
          progress={progress.topics[topic.id]}
          current={progress.currentTopicId === topic.id}
          editMode={editMode}
          confirmingDelete={props.confirmingDeleteTopicId === topic.id}
          onSelect={() => props.onSelectTopic(topic.id)}
          onEditClick={() => props.onEditTopic(topic)}
          onDeleteClick={(e) => props.onDeleteTopicClick(e, topic.id)}
          dragProps={editMode ? dragProps(topic.id) : undefined}
          resolveLocalized={props.resolveLocalized}
        />
      ))}
      {editMode && (
        // Lectures and practice get separate labels so the user can tell which list a button fills.
        <button type="button" onClick={() => onAddTopic(section)} className={styles.addLesson}>
          <Plus size={14} aria-hidden="true" /> {val(section === 'practice' ? HUB_TEXT.addPracticeButton : HUB_TEXT.addLessonButton)}
        </button>
      )}
    </div>
  );
}

type GroupShared = Omit<TopicGroupProps, 'topics' | 'section'>;

// Lectures first, then practice in its own labelled group numbered P1.., matching the sidebar.
function SplitTopics({ weekData, groupProps }: { weekData: WeekSectionViewModel | WeekCatalogAPI; groupProps: GroupShared }) {
  const { val } = useTranslation();
  const showPractice = weekData.practice.length > 0;
  return (
    <>
      <TopicGroup topics={weekData.lectures} {...groupProps} />
      {showPractice && (
        <div className={styles.practiceGroup} data-practice-group>
          <div className={styles.practiceLabel}>{val(HOME_TEXT.practice)}</div>
          <TopicGroup topics={weekData.practice} section="practice" {...groupProps} />
        </div>
      )}
    </>
  );
}

interface WeekActionsProps {
  editMode: boolean;
  confirmingDeleteWeek: boolean;
  onExportWeek?: () => void;
  exportBusy?: boolean;
  onEditWeek: () => void;
  onDeleteWeekClick: (e: React.MouseEvent) => void;
}

function WeekActions({ editMode, confirmingDeleteWeek, onExportWeek, exportBusy, onEditWeek, onDeleteWeekClick }: WeekActionsProps) {
  const { val } = useTranslation();
  if (!editMode && !onExportWeek) return null;
  return (
    <div className={styles.actions}>
      {onExportWeek && <IconButton icon={FileDown} label={val(HUB_TEXT.exportPdfWeek)} onClick={onExportWeek} disabled={exportBusy} />}
      {editMode && <IconButton icon={Pencil} label={val(HUB_TEXT.editSection)} onClick={onEditWeek} />}
      {editMode && (confirmingDeleteWeek ? (
        <Button variant="danger" size="sm" onClick={onDeleteWeekClick}>{val(HUB_TEXT.confirmDelete)}</Button>
      ) : (
        <IconButton icon={Trash2} label={val(HUB_TEXT.deleteWeek)} onClick={onDeleteWeekClick} />
      ))}
    </div>
  );
}

interface WeekSectionProps {
  weekKey: string;
  weekData: WeekSectionViewModel | WeekCatalogAPI;
  /** What you opened and how far you got, from the visit history. */
  progress?: SyllabusProgress;
  editMode: boolean;
  confirmingDeleteWeek: boolean;
  confirmingDeleteTopicId: string | null;
  onSelectTopic: (topicId: string) => void;
  onEditWeek: () => void;
  onDeleteWeekClick: (e: React.MouseEvent) => void;
  onAddTopic: (section: Section) => void;
  onEditTopic: (topic: Topic) => void;
  onDeleteTopicClick: (e: React.MouseEvent, topicId: string) => void;
  onMoveTopic?: (topicId: string, section: Section, toIndex: number) => void;
  /** Shows a PDF export button on the week header (also outside Edit Mode). */
  onExportWeek?: () => void;
  exportBusy?: boolean;
  resolveLocalized: (value?: unknown) => string;
}

export const WeekSection: React.FC<WeekSectionProps> = (props) => {
  const { weekKey, weekData, progress = EMPTY_PROGRESS, editMode, resolveLocalized } = props;
  const { val } = useTranslation();
  const [expanded, setExpanded] = useState(true);
  const ids = [...weekData.lectures, ...weekData.practice].map((t) => t.id);
  const isEmpty = ids.length === 0;
  const open = expanded || editMode;
  const bodyId = `week-body-${weekKey}`;
  const groupProps: GroupShared = {
    editMode, progress, resolveLocalized,
    confirmingDeleteTopicId: props.confirmingDeleteTopicId,
    onSelectTopic: props.onSelectTopic, onAddTopic: props.onAddTopic, onEditTopic: props.onEditTopic,
    onDeleteTopicClick: props.onDeleteTopicClick, onMoveTopic: props.onMoveTopic,
    sectionIds: [weekData.lectures.map((t) => t.id), weekData.practice.map((t) => t.id)],
  };

  return (
    <section className={styles.week}>
      <div className={styles.weekHeader}>
        <h3 className={styles.weekTitle}>
          <button type="button" className={styles.toggle} aria-expanded={open} aria-controls={bodyId} onClick={() => setExpanded((v) => !v)} disabled={editMode}>
            <ChevronRight className={styles.chevron} aria-hidden="true" />
            {/* A long week name is cut by the counts on the right; hovering shows it whole. */}
            <span dir="auto" className={styles.title} title={resolveLocalized(weekData.title)}>{resolveLocalized(weekData.title)}</span>
          </button>
        </h3>
        <span className={styles.counts}>
          {val(HUB_TEXT.lobbyLectures).replace('{count}', String(weekData.lectures.length))}
        </span>
        <WeekActions
          editMode={editMode}
          confirmingDeleteWeek={props.confirmingDeleteWeek}
          onExportWeek={props.onExportWeek}
          exportBusy={props.exportBusy}
          onEditWeek={props.onEditWeek}
          onDeleteWeekClick={props.onDeleteWeekClick}
        />
      </div>

      {open && (
        <div id={bodyId} className={styles.body}>
          {isEmpty && !editMode && <p className={styles.emptyHint}>{val(HUB_TEXT.noTopicsYet)}</p>}
          <SplitTopics weekData={weekData} groupProps={groupProps} />
        </div>
      )}
    </section>
  );
};
