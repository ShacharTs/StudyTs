import { memo, useEffect, useRef } from 'react';
import { useCanvasStore } from '@canvasStore';
import { CanvasPageView } from '../page/CanvasPageView';
import { registerViewportEl, watchFitPage } from './pageViewport';
import { useViewportControls } from './useViewportControls';
import styles from './Viewport.module.css';
import { cssVariables } from '@core/theme/cssVariables';
import { usePageDrop } from '../interaction/pageDropStore';

// Outlines of the objects being dragged to another page. Pages clip their content, so the preview lives above them.
function PageDropGhosts() {
  const ghosts = usePageDrop((s) => s.ghosts);
  return (
    <>
      {ghosts.map((g, i) => (
        <div key={i} className={`${styles.ghost} print-hide`} style={cssVariables({ '--left': `${g.left}px`, '--top': `${g.top}px`, '--width': `${g.width}px`, '--height': `${g.height}px` })} />
      ))}
    </>
  );
}

// The pages do not read the pan or zoom, so a pan or zoom step re-renders the world's transform only, not every page.
const PageList = memo(function PageList() {
  const pages = useCanvasStore((state) => state.doc.pages);
  const currentPageId = useCanvasStore((state) => state.currentPageId);
  return (
    <>
      {pages.map((p) => (
        <CanvasPageView
          key={p.id}
          pageId={p.id}
          printClassName="canvasPrintPage"
          dataCurrentPage={p.id === currentPageId ? 'true' : 'false'}
        />
      ))}
    </>
  );
});

export function Viewport() {
  const ref = useRef<HTMLDivElement>(null);
  const viewport = useCanvasStore((state) => state.viewport);

  useEffect(() => {
    registerViewportEl(ref.current);
    const stopFit = ref.current ? watchFitPage(ref.current) : undefined;
    return () => {
      stopFit?.();
      registerViewportEl(null);
    };
  }, []);

  useViewportControls(ref);

  return (
    <div ref={ref} className={`${styles.viewport} canvasPrintStage`}>
      <div
        className={`${styles.world} canvasPrintWorld`}
        data-testid="canvas-world"
        style={{
          transform: `translate(${viewport.panX}px, ${viewport.panY}px) scale(${viewport.zoom})`,
        }}
      >
        <PageList />
      </div>
      <PageDropGhosts />
    </div>
  );
}
