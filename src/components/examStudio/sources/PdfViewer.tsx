/** A source's PDF shown inside the page, under its row. Drawn with pdfjs rather than an iframe: the desktop app has no PDF plugin. */
import { useEffect, useRef, useState } from 'react';
import { API_PATHS } from '@core/shared/apiPaths';
import { drawPdf } from './pdfPages';
import { useStudyText } from '../shared/studyLabels';
import css from './SourcesPanel.module.css';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

export function PdfViewer({ slug, name }: { slug: string; name: string }) {
  const t = useStudyText();
  const pages = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    const into = pages.current;
    if (!into) return undefined;
    const stop = new AbortController();
    setPhase('loading');
    drawPdf(`${API_PATHS.examBank}/${encodeURIComponent(slug)}/source`, into, stop.signal).then(
      () => {
        if (!stop.signal.aborted) setPhase('ready');
      },
      (error: unknown) => {
        if (stop.signal.aborted) return;
        examsLog.warn('Showing a source PDF failed', undefined, error);
        setPhase('failed');
      },
    );
    return () => {
      stop.abort();
      into.replaceChildren();
    };
  }, [slug]);

  return (
    <section className={css.viewer} aria-label={t('pdfRegion', { name })}>
      {phase === 'loading' && <p className={css.meta} role="status">{t('pdfLoading')}</p>}
      {phase === 'failed' && <p className={css.problem} role="alert">{t('pdfFailed')}</p>}
      <div ref={pages} className={css.pages} />
    </section>
  );
}
