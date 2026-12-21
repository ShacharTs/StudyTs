/**
 * One topic of a week as a dense row. Figma: 01.7 Course & Lobby / TopicRow (State Default | Current | Visited).
 * Number, kind tile, title + kind label, how far you got (from the visit history) and a trailing chevron or check.
 * In Edit Mode the row stops being a link and shows edit/delete instead of the progress.
 */

import React from 'react';
import { Check, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { TopicKindIcon } from '../ui/TopicKindIcon';
import { useTopicKindLabel } from '../ui/topicKinds';
import type { TopicCardViewModel } from './topicCardViewModels';
import type { TopicCatalogEntry } from '../../core/courseDataLoader';
import type { TopicProgress } from '../designNext/hub/syllabusModel';
import { Latex } from '@engine/latex';
import { useTranslation, HUB_TEXT } from '@i18n';
import { Button, IconButton } from '../designNext/ui';
import styles from './TopicRow.module.css';
import type { TopicAttachment } from '@core/shared/topicAttachment';
import { textOf } from '@core/shared/valueHelpers';

interface TopicRowProps {
  topic: TopicCardViewModel | TopicCatalogEntry;
  /** "01" for lectures, "P1" for practice, like the sidebar. */
  number: string;
  progress?: TopicProgress;
  /** The topic you opened last in this course. */
  current?: boolean;
  editMode: boolean;
  confirmingDelete: boolean;
  onSelect: () => void;
  onEditClick: () => void;
  onDeleteClick: (e: React.MouseEvent) => void;
  dragProps?: React.HTMLAttributes<HTMLDivElement>;
  resolveLocalized: (value?: unknown) => string;
}

function EditActions({ confirmingDelete, onEditClick, onDeleteClick }: Pick<TopicRowProps, 'confirmingDelete' | 'onEditClick' | 'onDeleteClick'>) {
  const { val } = useTranslation();
  return (
    <span className={styles.actions}>
      <IconButton icon={Pencil} label={val(HUB_TEXT.editTopic)} onClick={onEditClick} />
      {confirmingDelete ? (
        <Button variant="danger" size="sm" onClick={onDeleteClick}>{val(HUB_TEXT.confirmDelete)}</Button>
      ) : (
        <IconButton icon={Trash2} label={val(HUB_TEXT.deleteTopic)} onClick={onDeleteClick} />
      )}
    </span>
  );
}

// "PDF" or "PPTX · PDF" for a document lesson, from its attached files; empty when it has none yet.
function documentTypeLabel(attachments: TopicAttachment[] | undefined): string {
  const names = (attachments ?? []).map((a) => (a.type === 'link' ? 'Link' : (a.type ?? '').toUpperCase()));
  return [...new Set(names)].join(' · ');
}

// The number, kind icon, title and kind label every row starts with.
function RowContent({ topic, number, resolveLocalized }: Pick<TopicRowProps, 'topic' | 'number' | 'resolveLocalized'>) {
  const kind = topic.kind ?? 'canvas';
  const kindLabel = useTopicKindLabel(kind);
  const files = kind === 'file' ? documentTypeLabel((topic as { attachments?: TopicAttachment[] }).attachments) : '';
  return (
    <>
      <span className={styles.number}>{number}</span>
      <span className={styles.kind}>
        <TopicKindIcon kind={kind} size={14} decorative />
      </span>
      <span className={styles.text}>
        <span className={styles.title} dir="auto">
          <Latex text={textOf(topic.title, resolveLocalized)} />
        </span>
        <span className={styles.kindLabel}>{files || kindLabel}</span>
      </span>
    </>
  );
}

// A finished topic shows a check, unless it is the one open now.
function RowEnd({ done, current }: { done: boolean; current: boolean }) {
  return done && !current ? <Check className={styles.done} aria-hidden="true" /> : <ChevronRight className={styles.chevron} aria-hidden="true" />;
}

export function TopicRow(props: TopicRowProps) {
  const { topic, number, progress, current = false, editMode, onSelect, dragProps, resolveLocalized } = props;
  const state = current ? styles.current : progress?.done ? styles.visited : '';
  const content = <RowContent topic={topic} number={number} resolveLocalized={resolveLocalized} />;

  if (editMode) {
    return (
      <div className={`${styles.row} ${styles.editing}`} data-topic-row {...dragProps}>
        {content}
        <EditActions confirmingDelete={props.confirmingDelete} onEditClick={props.onEditClick} onDeleteClick={props.onDeleteClick} />
      </div>
    );
  }

  return (
    <button type="button" className={`${styles.row} ${state}`} data-topic-row aria-current={current ? 'step' : undefined} onClick={onSelect}>
      {content}
      <RowEnd done={Boolean(progress?.done)} current={current} />
    </button>
  );
}
