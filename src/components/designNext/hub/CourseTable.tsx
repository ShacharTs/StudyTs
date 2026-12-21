import { useState, type DragEvent } from 'react';
import { CirclePlay, Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslation, HUB_TEXT } from '@i18n';
import { Button, GroupLabel, IconButton, KbdBadge, Menu, ProgressBar } from '../ui';
import { fillText } from './fillText';
import { positionProgress } from './lobbyPickUpModel';
import type { LobbyRow } from './lobbyModel';
import styles from './CourseTable.module.css';

type CourseTableRow = LobbyRow;

interface CourseTableProps {
  rows: CourseTableRow[];
  /** The course of the Continue hero; its row is highlighted. */
  currentCourseId?: string;
  confirmingDeleteId: string | null;
  shortcut: string;
  onOpenCourse: (courseId: string) => void;
  onResume: (courseId: string, topicId: string) => void;
  onEdit: (courseId: string) => void;
  onExport: (courseId: string) => void;
  /** Original files as plain folders, no JSON. */
  onExportFiles: (courseId: string) => void;
  /** First call asks to confirm, the second deletes (CourseHub owns the state). */
  onDeleteClick: (courseId: string) => void;
  onCancelDelete: () => void;
  onNewCourse: () => void;
  onDropArchive: (file: File) => void;
}

function shortPosition(row: LobbyRow, val: (v: never) => string): string | null {
  const position = row.resume?.position;
  if (!position || position.total === undefined) return null;
  const template = val((position.kind === 'step' ? HUB_TEXT.lobbyStepShort : HUB_TEXT.lobbyPageShort) as never);
  return fillText(template, { n: position.index + 1, total: position.total });
}

// Figma: DropRow. Last row of the table: create a course, or drop a .zip archive onto it.
function DropRow({ shortcut, onNewCourse, onDropArchive }: Pick<CourseTableProps, 'shortcut' | 'onNewCourse' | 'onDropArchive'>) {
  const { val } = useTranslation();
  const [over, setOver] = useState(false);
  const onDragOver = (event: DragEvent) => {
    if (!Array.from(event.dataTransfer.items).some((item) => item.kind === 'file')) return;
    event.preventDefault();
    setOver(true);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const file = Array.from(event.dataTransfer.files).find((f) => f.name.toLowerCase().endsWith('.zip'));
    if (file) onDropArchive(file);
  };
  return (
    <button
      type="button"
      className={`${styles.dropRow} ${over ? styles.dropOver : ''}`}
      onClick={onNewCourse}
      onDragOver={onDragOver}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <Plus className={styles.dropIcon} aria-hidden="true" />
      <span className={styles.dropLabel}>{val(HUB_TEXT.newCourse)}</span>
      <span className={styles.dropHint}>{val(HUB_TEXT.lobbyDropHint)}</span>
      <KbdBadge>{shortcut}</KbdBadge>
    </button>
  );
}

type RowHandlers = Pick<CourseTableProps, 'onOpenCourse' | 'onResume' | 'onEdit' | 'onExport' | 'onExportFiles' | 'onDeleteClick' | 'onCancelDelete'>;

// The Continue cell: the topic to resume, where in it, and a progress bar.
function ContinueCell({ row }: { row: CourseTableRow }) {
  const { val } = useTranslation();
  const resume = row.resume;
  const progress = positionProgress(resume?.position);
  const position = shortPosition(row, val as never);
  return (
    <span role="cell" className={styles.continue}>
      {resume && (
        <>
          <span className={styles.continueLine}>
            <span className={styles.continueTitle} dir="auto">{resume.title}</span>
            {position && <span className={styles.position}>{position}</span>}
          </span>
          {progress !== undefined && <ProgressBar value={progress} />}
        </>
      )}
    </span>
  );
}

// The two buttons that ask before a course is deleted. The wrapper marks the confirm zone so CourseHub cancels on presses outside it.
function DeleteConfirm({ row, onDeleteClick, onCancelDelete }: { row: CourseTableRow } & Pick<RowHandlers, 'onDeleteClick' | 'onCancelDelete'>) {
  const { val } = useTranslation();
  return (
    <span className={styles.confirm} data-delete-confirm="">
      <Button variant="danger" size="sm" onClick={() => onDeleteClick(row.id)} aria-label={val(HUB_TEXT.confirmDeleteCourseAria).replace('{title}', row.title)}>
        {val(HUB_TEXT.confirmDelete)}
      </Button>
      <Button size="sm" onClick={onCancelDelete}>{val(HUB_TEXT.cancel)}</Button>
    </span>
  );
}

// Resume and the More menu of one course.
function RowMenu({ row, handlers }: { row: CourseTableRow; handlers: RowHandlers }) {
  const { val } = useTranslation();
  const resume = row.resume;
  return (
    <>
      <IconButton
        icon={CirclePlay}
        label={fillText(val(HUB_TEXT.lobbyResumeTopic), { title: resume?.title ?? row.title })}
        disabled={!resume}
        onClick={() => resume && handlers.onResume(row.id, resume.topicId)}
      />
      <Menu
        label={fillText(val(HUB_TEXT.lobbyMoreActions), { title: row.title })}
        items={[
          { label: val(HUB_TEXT.editCourse), icon: Pencil, onSelect: () => handlers.onEdit(row.id) },
          { label: val(HUB_TEXT.exportCourseFiles), icon: Download, onSelect: () => handlers.onExportFiles(row.id) },
          { label: val(HUB_TEXT.exportCourse), icon: Download, onSelect: () => handlers.onExport(row.id) },
          { label: val(HUB_TEXT.deleteCourse), icon: Trash2, danger: true, onSelect: () => handlers.onDeleteClick(row.id) },
        ]}
      />
    </>
  );
}

// One course: name, counts, where to continue, and its actions.
function CourseRow({ row, current, confirming, handlers }: { row: CourseTableRow; current: boolean; confirming: boolean; handlers: RowHandlers }) {
  return (
    <div role="row" className={`${styles.row} ${styles.course} ${current ? styles.current : ''}`} onClick={() => handlers.onOpenCourse(row.id)}>
      <span role="cell" className={styles.name}>
        {/* The title is the row's keyboard target; a click anywhere else on the row opens the course too. */}
        <button type="button" className={styles.title} dir="auto" onClick={(event) => { event.stopPropagation(); handlers.onOpenCourse(row.id); }}>
          {row.title}
        </button>
        {row.description && <span className={styles.description} dir="auto">{row.description}</span>}
      </span>
      <span role="cell" className={`${styles.num} ${styles.mono}`}>{row.weeks}</span>
      <span role="cell" className={`${styles.num} ${styles.mono}`}>{row.lectures}</span>
      <ContinueCell row={row} />
      <span role="cell" className={styles.actions} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
        {confirming ? <DeleteConfirm row={row} onDeleteClick={handlers.onDeleteClick} onCancelDelete={handlers.onCancelDelete} /> : <RowMenu row={row} handlers={handlers} />}
      </span>
    </div>
  );
}

/** Figma: CourseTableHeader + CourseRow + DropRow inside a ListCard. One dense, scannable row per course. */
export function CourseTable(props: CourseTableProps) {
  const { rows, currentCourseId, confirmingDeleteId } = props;
  const { val } = useTranslation();

  return (
    <div className={styles.card}>
      <div role="table" aria-label={val(HUB_TEXT.coursesTitle)} className={styles.table}>
        <div role="row" className={`${styles.row} ${styles.head}`}>
          <span role="columnheader"><GroupLabel>{val(HUB_TEXT.lobbyColCourse)}</GroupLabel></span>
          <span role="columnheader" className={styles.num}><GroupLabel>{val(HUB_TEXT.lobbyColWeeks)}</GroupLabel></span>
          <span role="columnheader" className={styles.num}><GroupLabel>{val(HUB_TEXT.lobbyColLectures)}</GroupLabel></span>
          <span role="columnheader"><GroupLabel>{val(HUB_TEXT.lobbyColContinue)}</GroupLabel></span>
          <span role="columnheader" />
        </div>
        {rows.map((row) => (
          <CourseRow key={row.id} row={row} current={row.id === currentCourseId} confirming={confirmingDeleteId === row.id} handlers={props} />
        ))}
      </div>
      <span className={styles.spacer} />
      <DropRow shortcut={props.shortcut} onNewCourse={props.onNewCourse} onDropArchive={props.onDropArchive} />
    </div>
  );
}
