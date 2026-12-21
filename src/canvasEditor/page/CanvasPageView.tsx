import { memo } from 'react';
import { useCanvasStore, pageSizeMm, pxToMm } from '@canvasStore';
import { CanvasObjectFrame } from './CanvasObjectFrame';
import { useMarquee } from '../interaction/useMarquee';
import { AlignmentGuidesOverlay } from '../interaction/AlignmentGuidesOverlay';
import { DraftEdgeOverlay } from '../connectors/DraftEdgeOverlay';
import { spawnAtPoint, startLineDraw } from '../interaction/drawTools';
import { useContextMenu } from '../contextMenu/contextMenuStore';
import { usePageDrop } from '../interaction/pageDropStore';
import { PageBodySlot } from './body/PageBodySlot';
import { focusPageBody } from './body/pageBodyEditors';
import { useIsPagePreview } from './pagePreviewContext';
import styles from './Page.module.css';
import { cssVariables } from '@core/theme/cssVariables';
import marqueeOverlayStyles from '../interaction/AlignmentGuidesOverlay.module.css';

interface MarqueeOverlayProps {
  rect: { x: number; y: number; w: number; h: number } | null;
}

function MarqueeOverlay({ rect }: MarqueeOverlayProps) {
  if (!rect) return null;
  return (
    <div
      className={marqueeOverlayStyles.marquee}
      data-testid="marquee-overlay"
      style={cssVariables({ '--x': `${rect.x}mm`, '--y': `${rect.y}mm`, '--w': `${rect.w}mm`, '--h': `${rect.h}mm` })}
    />
  );
}

interface PageProps {
  pageId: string;
  printClassName?: string;
  // Print renders pass this: the on-screen page also carries a print class, so the class alone cannot mean read-only.
  readOnly?: boolean;
  dataCurrentPage?: 'true' | 'false';
}

// Memoised: a page re-renders when its own props or the store slices it reads change, not when a sibling page does.
export const CanvasPageView = memo(function CanvasPageView({ pageId, printClassName, dataCurrentPage, readOnly = false }: PageProps) {
  const page = useCanvasStore((state) => state.doc.pages.find((p) => p.id === pageId));
  const showGrid = useCanvasStore((state) => state.showGrid);
  const isDropTarget = usePageDrop((state) => state.targetPageId === pageId);
  const { marqueeRect, onPointerDown: onMarqueePointerDown } = useMarquee(pageId);
  const isPreview = useIsPagePreview();

  if (!page) return null;
  const { w, h } = pageSizeMm(page.orientation, page.paperSize);

  const handlePointerDown = (e: React.PointerEvent) => {
    useCanvasStore.getState().setCurrentPageId(pageId);
    if (e.target !== e.currentTarget) return;
    // Middle-button drags pan the viewport and right press opens the context menu: they must not
    // also spawn objects, draw lines or start a selection box.
    if (e.button !== 0) return;

    const tool = useCanvasStore.getState().activeTool;

    if (tool === 'hand') {
      return;
    }

    // Clicking empty paper below the text continues the page body, as in a word processor.
    // Deferred: the browser moves focus to the clicked paper after pointerdown, which would blur the body at once.
    if (tool === 'pointer') window.setTimeout(() => focusPageBody(pageId), 0);

    if (tool === 'text' || tool === 'shape') {
      const pageEl = e.currentTarget as HTMLElement;
      const rect = pageEl.getBoundingClientRect();
      const { zoom } = useCanvasStore.getState().viewport;
      const xMm = pxToMm(e.clientX - rect.left, zoom);
      const yMm = pxToMm(e.clientY - rect.top, zoom);
      spawnAtPoint(pageId, tool, xMm, yMm);
      return;
    }

    if (tool === 'line') {
      const pageEl = e.currentTarget as HTMLElement;
      const rect = pageEl.getBoundingClientRect();
      const { zoom } = useCanvasStore.getState().viewport;
      const xMm = pxToMm(e.clientX - rect.left, zoom);
      const yMm = pxToMm(e.clientY - rect.top, zoom);
      startLineDraw(pageId, xMm, yMm, pageEl, zoom);
      return;
    }

    onMarqueePointerDown(e);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    // Only empty canvas reaches here (objects stop propagation), so show the canvas menu, not the stale selection's.
    useCanvasStore.getState().clearSelection();
    useCanvasStore.getState().setCurrentPageId(pageId);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const { zoom } = useCanvasStore.getState().viewport;
    useContextMenu.getState().open(e.clientX, e.clientY, {
      pageId,
      xMm: pxToMm(e.clientX - rect.left, zoom),
      yMm: pxToMm(e.clientY - rect.top, zoom),
    });
  };

  return (
    <div
      className={`${printClassName ? `${styles.page} ${printClassName}` : styles.page}${isDropTarget ? ` ${styles.dropTarget}` : ''}`}
      data-page-id={page.id}
      data-paper-size={page.paperSize}
      data-orientation={page.orientation}
      data-current-page={dataCurrentPage}
      style={{ width: `${w}mm`, height: `${h}mm` }}
      onPointerDown={handlePointerDown}
      onContextMenu={handleContextMenu}
    >
      {showGrid && <div className={`${styles.grid} print-hide`} />}
      <PageBodySlot pageId={page.id} margin={page.margin} editable={!isPreview && !readOnly} />
      <DraftEdgeOverlay pageId={page.id} />
      <MarqueeOverlay rect={marqueeRect} />
      <AlignmentGuidesOverlay pageId={page.id} />
      {page.objects.map((id) => (
        <CanvasObjectFrame key={id} objectId={id} pageId={page.id} />
      ))}
    </div>
  );
});
