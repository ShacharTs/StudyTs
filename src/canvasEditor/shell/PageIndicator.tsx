import { useCanvasStore } from '@canvasStore';
import { useTranslation } from '@i18n';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { clampPageIndex } from '../viewport/pageViewport';
import styles from './StatusBar.module.css';

export function PageIndicator() {
  const pages = useCanvasStore((s) => s.doc.pages);
  const currentPageId = useCanvasStore((s) => s.currentPageId);
  const setCurrentPageId = useCanvasStore((s) => s.setCurrentPageId);
  const { val } = useTranslation();

  const total = pages.length;
  const index = Math.max(pages.findIndex((p) => p.id === currentPageId), 0);

  const goTo = (target: number) => {
    const clamped = clampPageIndex(target, total);
    const page = pages[clamped];
    if (!page) return;
    setCurrentPageId(page.id);
  };

  return (
    <div className={styles.group}>
      <button
        type="button"
        className={styles.navBtn}
        disabled={index <= 0}
        onClick={() => goTo(index - 1)}
        title={val({ key: 'canvasBlocks.statusBar.previousPage' })}
      >
        <ChevronLeft size={14} />
      </button>
      <span>{val({ key: 'canvasBlocks.statusBar.pageOf' }).replace('{n}', String(total === 0 ? 0 : index + 1)).replace('{total}', String(total))}</span>
      <button
        type="button"
        className={styles.navBtn}
        disabled={index >= total - 1}
        onClick={() => goTo(index + 1)}
        title={val({ key: 'canvasBlocks.statusBar.nextPage' })}
      >
        <ChevronRight size={14} />
      </button>
    </div>
  );
}
