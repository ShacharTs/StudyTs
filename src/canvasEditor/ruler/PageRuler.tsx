import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useCanvasStore, pageSizeMm, PX_PER_MM } from '@canvasStore';
import { useTranslation } from '@i18n';
import { buildRulerTicks } from './rulerTicks';
import { useRulerVisibility } from './rulerVisibility';
import { followPlacement } from './followPlacement';
import styles from './PageRuler.module.css';

interface Placement {
  /** Where the page's left edge sits, measured from the ruler row's left edge. */
  left: number;
  /** Screen pixels per millimetre as the page is drawn right now (fit, zoom and any scale). */
  pxPerMm: number;
}

// Reads the page's real screen rect, so the ruler follows the paper however the stage is scaled,
// panned or resized. Falls back to the store zoom where layout is not measurable (tests, first paint).
function measurePlacement(pageId: string, rulerEl: HTMLElement, widthMm: number, fallbackPxPerMm: number): Placement {
  const pageEl = document.querySelector<HTMLElement>(`[data-page-id="${pageId}"]`);
  const rowLeft = rulerEl.getBoundingClientRect().left;
  if (!pageEl) return { left: 0, pxPerMm: fallbackPxPerMm };
  const rect = pageEl.getBoundingClientRect();
  if (rect.width === 0 || widthMm === 0) return { left: rect.left - rowLeft, pxPerMm: fallbackPxPerMm };
  return { left: rect.left - rowLeft, pxPerMm: rect.width / widthMm };
}

/**
 * Read-only ruler drawn at the page's on-screen scale. It is placed with the measured page rect, so the
 * margins and ticks stay on the paper while the stage pans, zooms or the dock opens and closes.
 */
export function PageRuler() {
  const visible = useRulerVisibility((s) => s.visible);
  const page = useCanvasStore((s) => s.doc.pages.find((p) => p.id === s.currentPageId) ?? s.doc.pages[0]);
  const zoom = useCanvasStore((s) => s.viewport.zoom);
  const { val } = useTranslation();
  const rulerRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);

  const model = useMemo(() => {
    if (!page) return null;
    const size = pageSizeMm(page.orientation, page.paperSize);
    return buildRulerTicks({ widthMm: size.w, marginMm: page.margin });
  }, [page]);

  // Measures when something can move the paper (pan, zoom, resize, scroll, a transition) and stops once it is
  // still, so the ruler follows panning and zooming without a frame loop running while the canvas is idle.
  useLayoutEffect(() => {
    if (!visible || !model || !page || !rulerRef.current) return;
    const rulerEl = rulerRef.current;
    const pageId = page.id;
    const widthMm = model.widthMm;
    const fallbackPxPerMm = PX_PER_MM * zoom;
    const pageEl = document.querySelector<HTMLElement>(`[data-page-id="${pageId}"]`);
    let last: Placement | null = null;
    return followPlacement({
      measure: () => {
        const next = measurePlacement(pageId, rulerEl, widthMm, fallbackPxPerMm);
        if (last && Math.abs(next.left - last.left) <= 0.5 && Math.abs(next.pxPerMm - last.pxPerMm) <= 0.001) return false;
        last = next;
        setPlacement(next);
        return true;
      },
      observe: [rulerEl, pageEl, pageEl?.parentElement].filter((el): el is HTMLElement => Boolean(el)),
      subscribe: (onChange) => useCanvasStore.subscribe((s, prev) => {
        if (s.viewport !== prev.viewport) onChange();
      }),
    });
  }, [visible, model, page, zoom]);

  if (!visible || !model) return null;

  const pxPerMm = placement?.pxPerMm ?? PX_PER_MM * zoom;
  const left = placement?.left ?? 0;
  const widthPx = model.widthMm * pxPerMm;
  const startPx = model.marginStartMm * pxPerMm;
  const endPx = (model.widthMm - model.marginEndMm) * pxPerMm;

  return (
    <div
      ref={rulerRef}
      className={styles.ruler}
      role="img"
      aria-label={val({ key: 'canvasBlocks.ribbon.layout.ruler.label' })}
      data-testid="page-ruler"
    >
      <div className={styles.strip} style={{ left: `${left}px`, width: `${widthPx}px` }}>
        <div className={styles.margin} style={{ left: 0, width: `${startPx}px` }} data-testid="page-ruler-margin-start" />
        <div className={styles.margin} style={{ right: 0, width: `${endPx}px` }} data-testid="page-ruler-margin-end" />
        {model.ticks.map((tick) => (
          <span
            key={tick.mm}
            data-ruler-tick
            className={`${styles.tick} ${styles[tick.kind]}`}
            style={{ left: `${tick.mm * pxPerMm}px` }}
          >
            {tick.label !== null && <span className={styles.label}>{tick.label}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
