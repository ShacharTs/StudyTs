import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useCanvasStore, addPage, removePage, movePage, pageSizeMm, PX_PER_MM } from '@canvasStore';
import { centerPage } from '../viewport/pageViewport';
import styles from './PagesPanel.module.css';
import { CanvasPageView } from './CanvasPageView';
import { PagePreviewProvider } from '@canvasEditor/page/pagePreviewContext';
import { IconButton } from '../../components/designNext/ui/IconButton';
import { useTranslation } from '@i18n';

// Figma B Pages tab: a 100px wide page thumbnail with its number on the left.
const THUMB_W = 100;

interface PageThumbnailProps {
  pageId: string;
  index: number;
}

export function PageThumbnail({ pageId, index }: PageThumbnailProps) {
  void index;
  const page = useCanvasStore((state) => state.doc.pages.find((p) => p.id === pageId));
  const currentPageId = useCanvasStore((state) => state.currentPageId);
  if (!page) return null;

  const { w: pageWmm, h: pageHmm } = pageSizeMm(page.orientation, page.paperSize);
  const scale = THUMB_W / (pageWmm * PX_PER_MM);
  const boxH = pageHmm * PX_PER_MM * scale;

  return (
    <div
      className={`${styles.thumb} ${currentPageId === pageId ? styles.thumbActive : ''}`}
      data-testid="thumb-outer"
      style={{ width: THUMB_W, height: boxH }}
      onClick={() => useCanvasStore.getState().setCurrentPageId(pageId)}
    >
      <div
        className={styles.thumbInner}
        data-testid="thumb-inner"
        style={{ transform: `scale(${scale})`, pointerEvents: 'none' }}
      >
        <PagePreviewProvider value={true}>
          <CanvasPageView pageId={pageId} />
        </PagePreviewProvider>
      </div>
    </div>
  );
}

function moveTo(pageId: string, index: number): void {
  movePage(pageId, index);
  centerPage(useCanvasStore.getState().doc.pages, index);
}

// A new page becomes the current page and scrolls into view, so adding one never looks like a no-op.
function addAndShow(afterIndex: number): void {
  const page = addPage(afterIndex);
  const state = useCanvasStore.getState();
  state.setCurrentPageId(page.id);
  centerPage(state.doc.pages, state.doc.pages.findIndex((p) => p.id === page.id));
}

export function PagesPanel() {
  const pages = useCanvasStore((state) => state.doc.pages);
  const currentPageId = useCanvasStore((state) => state.currentPageId);
  const { val } = useTranslation();

  return (
    <div className={styles.panel}>
      {pages.map((page, i) => (
        <div key={page.id} className={`${styles.pageRow} ${currentPageId === page.id ? styles.pageRowActive : ''}`}>
          <span className={styles.pageNumber}>{i + 1}</span>
          <PageThumbnail pageId={page.id} index={i} />
          {/* Page actions show on hover or keyboard focus, so the list reads like the Figma Pages tab. */}
          <div className={styles.actions}>
            <IconButton icon={ArrowUp} data-testid={`page-move-up-${i}`} label={val({ key: 'canvasBlocks.pages.moveUp' })} disabled={i === 0} onClick={() => moveTo(page.id, i - 1)} />
            <IconButton icon={ArrowDown} data-testid={`page-move-down-${i}`} label={val({ key: 'canvasBlocks.pages.moveDown' })} disabled={i === pages.length - 1} onClick={() => moveTo(page.id, i + 1)} />
            <IconButton icon={Plus} data-testid={`page-insert-${i}`} label={val({ key: 'canvasBlocks.pages.insertAfter' })} onClick={() => addAndShow(i)} />
            <IconButton
              icon={Trash2}
              data-testid={`page-delete-${i}`}
              label={val({ key: 'canvasBlocks.pages.delete' })}
              disabled={pages.length <= 1}
              onClick={() => {
                if (window.confirm(val({ key: 'canvasBlocks.pages.confirmDelete' }).replace('{n}', String(i + 1)))) removePage(page.id);
              }}
            />
          </div>
        </div>
      ))}
      <button
        type="button"
        data-testid="pages-panel-add"
        className={styles.addPageBtn}
        title={val({ key: 'canvasBlocks.pages.add' })}
        onClick={() => addAndShow(pages.length - 1)}
      >
        <Plus size={14} aria-hidden="true" />
        {val({ key: 'canvasBlocks.pages.addLabel' })}
      </button>
    </div>
  );
}
