/** The sources list under the topic rail: one row per bank, plus imports that have no bank yet. Each row has a status pill (Figma B SourceRow). */
import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Button, Pill, type PillTone } from '../../designNext/ui';
import { useStudyText, type StudyLabels } from '../shared/studyLabels';
import { fill } from '../shared/studyModel';
import type { ImportJob } from './useSourceImport';
import { PdfViewer } from './PdfViewer';
import { SourceJsonViewer } from './SourceJsonViewer';
import { SourceMenu } from './SourceMenu';
import css from './SourcesPanel.module.css';

export interface SourceRow {
  slug: string;
  name: string;
  questionCount: number;
  importedAt: string;
  reading: boolean;
  hidden: boolean;
  canReread: boolean;
  // The original PDF is saved, so it can be shown here.
  hasPdf: boolean;
  // How the last Read again ended; absent in the normal state.
  outcome?: { text: string; failed: boolean };
}

export interface SourcesPanelProps {
  labels: StudyLabels;
  rows: SourceRow[];
  pending: ImportJob[];
  onToggleHidden: (slug: string) => void;
  onRead: (slug: string) => void;
  onRemove: (slug: string) => void;
  onShowQuestions: (name: string) => void;
}

function dateText(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

function pendingText(labels: StudyLabels, job: ImportJob): string {
  if (job.status === 'failed') return labels.sourcesFailed;
  if (job.status === 'reading') return labels.sourcesReading;
  return labels.sourcesWaiting;
}

type SourceItemProps = Pick<SourcesPanelProps, 'labels' | 'onToggleHidden' | 'onRead' | 'onRemove' | 'onShowQuestions'> & {
  row: SourceRow;
  viewing: boolean;
  onView: () => void;
};

// Shows or hides the saved PDF or the bank's JSON source when no PDF is stored.
function SourceToggle({ row, viewing, onView }: Pick<SourceItemProps, 'row' | 'viewing' | 'onView'>) {
  const t = useStudyText();
  const label = row.hasPdf ? (viewing ? 'pdfHide' : 'pdfView') : (viewing ? 'sourceHide' : 'sourceView');
  const named = row.hasPdf ? (viewing ? 'pdfHideNamed' : 'pdfViewNamed') : (viewing ? 'sourceHideNamed' : 'sourceViewNamed');
  return (
    <Button
      aria-expanded={viewing}
      aria-label={t(named, { name: row.name })}
      onClick={onView}
    >
      {t(label)}
    </Button>
  );
}

// One source with its actions, and its PDF or JSON underneath while it is open.
// Figma SourceRow status pill: the row's state in one word; the meta line carries the detail.
function sourceStatus(row: SourceRow): { tone: PillTone; key: 'sourceStatusReady' | 'sourceStatusReading' | 'sourceStatusFailed' | 'sourceStatusHidden' } {
  if (row.reading) return { tone: 'accent', key: 'sourceStatusReading' };
  if (row.outcome?.failed) return { tone: 'danger', key: 'sourceStatusFailed' };
  if (row.hidden) return { tone: 'neutral', key: 'sourceStatusHidden' };
  return { tone: 'success', key: 'sourceStatusReady' };
}

function SourceItem({ labels, row, viewing, onView, onToggleHidden, onRead, onRemove, onShowQuestions }: SourceItemProps) {
  const t = useStudyText();
  const status = sourceStatus(row);
  return (
      <li className={css.row} data-hidden={row.hidden ? 'true' : 'false'}>
        <FileText className={css.fileIcon} data-failed={row.outcome?.failed === true} aria-hidden="true" />
        <div className={css.text}>
          <div className={css.name} title={row.name}>{row.name}</div>
          <div className={css.meta}>
            {row.reading
              ? labels.sourcesReading
              : [fill(labels.sourcesQuestions, { count: row.questionCount }), dateText(row.importedAt), row.hasPdf ? '' : t('pdfNone')].filter(Boolean).join(' · ')}
          </div>
          {row.outcome && <div className={row.outcome.failed ? css.problem : css.meta} role="status">{row.outcome.text}</div>}
        </div>
        <div className={css.actions}>
          <Pill tone={status.tone} showDot>{t(status.key)}</Pill>
          <SourceToggle row={row} viewing={viewing} onView={onView} />
          {/* A hidden source's questions are not in the bank, so there is nothing to open. */}
          <Button variant="secondary" size="sm" disabled={row.hidden} aria-label={t('sourceQuestions', { name: row.name })} onClick={() => onShowQuestions(row.name)}>
            {t('sourceQuestionsShort')}
          </Button>
          <SourceMenu
          labels={labels}
          name={row.name}
          hidden={row.hidden}
          reading={row.reading}
          canReread={row.canReread}
          onToggleHidden={() => onToggleHidden(row.slug)}
          onRead={() => onRead(row.slug)}
          onRemove={() => onRemove(row.slug)}
          />
        </div>
        {viewing && (row.hasPdf ? <PdfViewer slug={row.slug} name={row.name} /> : <SourceJsonViewer slug={row.slug} name={row.name} />)}
      </li>
  );
}

export function SourcesPanel({ labels, rows, pending, onToggleHidden, onRead, onRemove, onShowQuestions }: SourcesPanelProps) {
  // One PDF is open at a time, under its own row.
  const [viewing, setViewing] = useState<string | null>(null);
  const empty = rows.length === 0 && pending.length === 0;

  return (
    <section className={css.panel} aria-label={labels.sourcesTitle}>
      {empty && <p className={css.empty}>{labels.sourcesEmpty}</p>}
      <ul className={css.list}>
        {pending.map((job) => (
          <li key={job.id} className={css.row}>
            <FileText className={css.fileIcon} aria-hidden="true" />
            <div className={css.text}>
              <div className={css.name} title={job.name}>{job.name}</div>
              <div className={css.meta}>{pendingText(labels, job)}</div>
            </div>
          </li>
        ))}
        {rows.map((row) => (
          <SourceItem
            key={row.slug}
            labels={labels}
            row={row}
            viewing={viewing === row.slug}
            onView={() => setViewing(viewing === row.slug ? null : row.slug)}
            onToggleHidden={onToggleHidden}
            onRead={onRead}
            onRemove={onRemove}
            onShowQuestions={onShowQuestions}
          />
        ))}
      </ul>
    </section>
  );
}
