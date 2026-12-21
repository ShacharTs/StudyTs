import { useMemo } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { GRID_MM, useCanvasStore } from '@canvasStore';
import { useTranslation } from '@i18n';
import { PageIndicator } from '../../../canvasEditor/shell/PageIndicator';
import { markViewMovedByUser, refitCurrentPage } from '../../../canvasEditor/viewport/pageViewport';
import baseBar from '../../../canvasEditor/shell/StatusBar.module.css';
import { formatMm, selectionBounds } from './selectionBounds';
import styles from './RightDock.module.css';

const ZOOM_STEP = 1.1;

const fill = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce((text, [key, value]) => text.replace(`{${key}}`, String(value)), template);

/** The metrics of the current selection, the grid and the zoom. */
export function StatusBar() {
  const { val } = useTranslation();
  const objects = useCanvasStore((s) => s.doc.objects);
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const snapEnabled = useCanvasStore((s) => s.snapEnabled);
  const zoom = useCanvasStore((s) => s.viewport.zoom);
  const setViewport = useCanvasStore((s) => s.setViewport);
  const bounds = useMemo(() => selectionBounds(objects, selectedIds), [objects, selectedIds]);
  const t = (key: string) => val({ key: `canvasBlocks.chrome.${key}` });

  const selection = bounds
    ? fill(bounds.count === 1 ? t('selectionOne') : t('selection'), { count: bounds.count, w: formatMm(bounds.w), h: formatMm(bounds.h) })
    : null;

  return (
    <div className={`${baseBar.bar} ${styles.statusBar} print-hide`}>
      <div className={baseBar.cluster}>
        <PageIndicator />
        {selection && (
          <span>{selection}</span>
        )}
      </div>
      <div className={baseBar.cluster}>
        <span>{`${fill(t('grid'), { mm: GRID_MM })} · ${t(snapEnabled ? 'snapOn' : 'snapOff')}`}</span>
        <button type="button" className={styles.fitBtn} onClick={refitCurrentPage} title={t('fitTooltip')}>
          {t('fit')}
        </button>
        <div className={baseBar.group}>
          <button type="button" className={baseBar.navBtn} onClick={() => { markViewMovedByUser(); setViewport({ zoom: zoom / ZOOM_STEP }); }} title={t('zoomOut')}>
            <ZoomOut size={14} />
          </button>
          <span className={baseBar.zoomValue} onClick={refitCurrentPage} title={t('zoomReset')}>
            {fill(t('zoom'), { percent: Math.round(zoom * 100) })}
          </span>
          <button type="button" className={baseBar.navBtn} onClick={() => { markViewMovedByUser(); setViewport({ zoom: zoom * ZOOM_STEP }); }} title={t('zoomIn')}>
            <ZoomIn size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
