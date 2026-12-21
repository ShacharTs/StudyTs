/** A JSON source bank shown inline under its row when no PDF source file is attached. */
import { useEffect, useState } from 'react';
import { API_PATHS } from '@core/shared/apiPaths';
import { useStudyText } from '../shared/studyLabels';
import { areaLog } from '../../../core/logger';
import css from './SourcesPanel.module.css';

const examsLog = areaLog('exams');

export function SourceJsonViewer({ slug, name }: { slug: string; name: string }) {
  const t = useStudyText();
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [content, setContent] = useState('');

  useEffect(() => {
    const stop = new AbortController();
    setPhase('loading');
    setContent('');
    fetch(`${API_PATHS.examBank}/${encodeURIComponent(slug)}`, { signal: stop.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((data) => {
        if (stop.signal.aborted) return;
        setContent(JSON.stringify(data, null, 2));
        setPhase('ready');
      })
      .catch((error: unknown) => {
        if (stop.signal.aborted) return;
        examsLog.warn('Showing a JSON exam bank source failed', undefined, error);
        setPhase('failed');
      });
    return () => stop.abort();
  }, [slug]);

  return (
    <section className={css.viewer} aria-label={t('sourceRegion', { name })}>
      {phase === 'loading' && <p className={css.meta} role="status">{t('sourceLoading')}</p>}
      {phase === 'failed' && <p className={css.problem} role="alert">{t('sourceFailed')}</p>}
      {phase === 'ready' && <pre className={css.json} dir="ltr">{content}</pre>}
    </section>
  );
}
