import { isStepSpec } from '@core/validation/visualSpec/visualSpecKind';
import { useEffect, useState } from 'react';
import { useTranslation, PLAYER_TEXT } from '@i18n';
import { type VisualSpec } from '@core/types/visualSpec';
import { EXPORT_FPS_OPTIONS, VIDEO_FPS, VIDEO_HEIGHT, VIDEO_WIDTH, type ExportFps } from '@engine/export/videoSettings';
import { Button } from '@components/designNext/ui/Button';
import { AppDialog } from '../ui/AppDialog';
import { estimateSecondsLeft } from './exportEstimate';
import { useMp4Export, type Mp4Export } from './useMp4Export';
import styles from './ExportMp4Button.module.css';

const fill = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce((text, [key, value]) => text.replace(`{${key}}`, String(value)), template);

// Revoked right after the click: the browser has already started the download from the object URL.
function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

type Translate = (key: keyof typeof PLAYER_TEXT) => string;

function ExportStatus({ run, left, t }: { run: Mp4Export; left: number | null; t: Translate }) {
  if (run.phase === 'running') {
    return (
      <div className={styles.progress} role="status">
        <progress className={styles.bar} max={run.total || 1} value={run.done} />
        <span className={styles.line}>
          {run.total > 0 ? fill(t('exportFrames'), { done: run.done, total: run.total }) : ''}
          {left !== null ? ` · ${fill(t('exportEta'), { s: left })}` : ''}
        </span>
      </div>
    );
  }
  if (run.phase === 'done') return <p className={styles.result}>{t('exportDone')}</p>;
  if (run.phase === 'cancelled') return <p className={styles.result}>{t('exportCancelled')}</p>;
  if (run.phase === 'error') return <p className={styles.error} role="alert">{run.error}</p>;
  return null;
}

function ExportActions({ run, topicId, fps, t }: { run: Mp4Export; topicId: string; fps: ExportFps; t: Translate }) {
  const done = run.phase === 'done';
  return (
    <div className={styles.actions}>
      {run.phase === 'running' ? (
        <Button onClick={run.cancel}>{t('exportCancel')}</Button>
      ) : (
        <>
          {done && run.blob && <Button variant="accent" onClick={() => saveBlob(run.blob!, `${topicId}.mp4`)}>{t('exportSave')}</Button>}
          <Button variant={done ? 'secondary' : 'accent'} onClick={() => run.start(fps)}>{t(done ? 'exportAgain' : 'exportRender')}</Button>
        </>
      )}
    </div>
  );
}

/** A dialog that shows the settings, progress with an estimate, Cancel, and Save. */
export function ExportMp4Button({ spec, topicId }: { spec: VisualSpec; topicId: string }) {
  const animated = isStepSpec(spec) ? spec.steps.length > 0 : spec.motions.length > 0 || spec.narrations.length > 0 || (spec.audio?.length ?? 0) > 0;
  return animated ? <ExportMp4Dialog spec={spec} topicId={topicId} /> : null;
}

function ExportMp4Dialog({ spec, topicId }: { spec: VisualSpec; topicId: string }) {
  const { val } = useTranslation();
  const [open, setOpen] = useState(false);
  const [fps, setFps] = useState<ExportFps>(VIDEO_FPS);
  const run = useMp4Export(spec);
  // A second clock tick keeps the estimate moving between progress callbacks.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (run.phase !== 'running') return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [run.phase]);

  const left = estimateSecondsLeft(run.done, run.total, now - run.startedAt);
  const t = (key: keyof typeof PLAYER_TEXT) => val(PLAYER_TEXT[key]);
  const percent = run.total > 0 ? Math.floor((run.done / run.total) * 100) : 0;
  const triggerLabel = run.phase === 'running'
    ? `${t('exportTitle')} · ${percent}%`
    : run.phase === 'done'
      ? `${t('exportTitle')} · ✓`
      : t('exportTitle');
  const running = run.phase === 'running';

  return (
    <>
      <Button onClick={() => setOpen(true)}>{triggerLabel}</Button>
      <AppDialog open={open} onOpenChange={setOpen} title={t('exportTitle')} description={t('exportDescription')} closeLabel={t('exportClose')}>
        <dl className={styles.facts}>
          <dt>{t('exportSize')}</dt>
          <dd>{`${VIDEO_WIDTH} × ${VIDEO_HEIGHT}`}</dd>
          <dt>{t('exportRate')}</dt>
          <dd className={styles.rate}>
            {EXPORT_FPS_OPTIONS.map((option) => (
              <Button key={option} size="sm" variant={fps === option ? 'primary' : 'secondary'} aria-pressed={fps === option} disabled={running} onClick={() => setFps(option)}>
                {option}
              </Button>
            ))}
          </dd>
          <dt>{t('exportCodec')}</dt>
          <dd>H.264</dd>
        </dl>
        <p className={styles.note}>{t('exportStageOnly')}</p>

        <ExportStatus run={run} left={left} t={t} />
        <ExportActions run={run} topicId={topicId} fps={fps} t={t} />
      </AppDialog>
    </>
  );
}
