import { lazy, Suspense, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ComponentType, type ReactNode } from 'react';
import { useTranslation } from '@i18n';
import { PageLoading } from '@engine/ui';
import {
  clampColumnWidth,
  columnBounds,
  columnWidth,
  readColumnWidth,
  widthFromPointer,
  writeColumnWidth,
} from './rightPanelWidth';
import { INSPECTOR_TABS, showInspectorTab, usePanelChoice, visiblePanels, type RightPanelId } from './rightDockStore';
import { SegmentedControl } from '../ui/SegmentedControl';
import { DockActionsSlot } from './dockActionsSlot';
import styles from './RightDock.module.css';

// The inspector panels belong to the canvas editor (page thumbnails draw mathlive formulas and tiptap bodies),
// so they load on first open instead of pulling the editor into the app's startup chunks.
const LayersPanel = lazy(() => import('../../../canvasEditor/layers/LayersPanel').then((m) => ({ default: m.LayersPanel })));
const PagesPanel = lazy(() => import('../../../canvasEditor/page/PagesPanel').then((m) => ({ default: m.PagesPanel })));
const PropertiesPanel = lazy(() =>
  import('../../../canvasEditor/properties/PropertiesPanel').then((m) => ({ default: m.PropertiesPanel })),
);

// Keyboard step for the divider; a pointer drag is continuous.
const KEY_STEP = 16;

function subscribeResize(onChange: () => void): () => void {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

const readWindowWidth = () => window.innerWidth;

// The window width as a store, so the column re-lays out on resize instead of reading it once at render.
function useWindowWidth(): number {
  return useSyncExternalStore(subscribeResize, readWindowWidth, readWindowWidth);
}

// The AI panel's body comes from the app shell (it needs app state), so it has no component entry here.
const PANELS: Record<Exclude<RightPanelId, 'ai'>, { titleKey: string; Component: ComponentType }> = {
  layers: { titleKey: 'canvasBlocks.panels.layers', Component: LayersPanel },
  pages: { titleKey: 'canvasBlocks.panels.pages', Component: PagesPanel },
  // Edits the current selection; it reads the selection from the canvas store itself.
  properties: { titleKey: 'canvasBlocks.panels.properties', Component: PropertiesPanel },
};

/** Right column: the open panels stacked in fixed order, sharing the column height. Draws nothing when all are closed. */
export function RightDock({ renderAi }: { renderAi?: () => ReactNode }) {
  const { val } = useTranslation();
  const choice = usePanelChoice();
  const windowWidth = useWindowWidth();
  const [saved, setSaved] = useState<number | null>(readColumnWidth);
  // Live width while dragging; saved to storage on release.
  const [dragging, setDragging] = useState<number | null>(null);
  const dragActive = useRef(false);
  const columnRef = useRef<HTMLDivElement>(null);
  // Where the AI panel puts its header actions (settings, clear chat, close).
  const [aiActions, setAiActions] = useState<HTMLElement | null>(null);
  const shown = visiblePanels(choice);
  if (shown.length === 0) return null;
  // The column takes the widest open panel unless the user dragged it; either way the widest panel's bounds hold.
  const requested = dragging ?? saved;
  const width = requested === null ? columnWidth(shown, windowWidth) : clampColumnWidth(requested, shown, windowWidth);
  const bounds = columnBounds(shown, windowWidth);
  const isRtl = (): boolean => columnRef.current !== null && getComputedStyle(columnRef.current).direction === 'rtl';

  const commit = (next: number) => {
    writeColumnWidth(next);
    setSaved(next);
  };

  const onDividerPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragActive.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onDividerPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragActive.current || !columnRef.current) return;
    const rect = columnRef.current.getBoundingClientRect();
    setDragging(clampColumnWidth(widthFromPointer(rect, event.clientX, isRtl()), shown, windowWidth));
  };

  const onDividerPointerUp = () => {
    if (!dragActive.current) return;
    dragActive.current = false;
    if (dragging !== null) commit(dragging);
    setDragging(null);
  };

  const onDividerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    // The divider sits on the column's inner edge: ArrowLeft widens it in LTR, ArrowRight in RTL.
    const widen = (event.key === 'ArrowLeft') !== isRtl();
    commit(clampColumnWidth(width + (widen ? KEY_STEP : -KEY_STEP), shown, windowWidth));
  };

  return (
    <div ref={columnRef} className={`${styles.column} print-hide`} style={{ width }}>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={val({ key: 'canvasBlocks.panels.resizeColumn' })}
        aria-valuemin={bounds.min}
        aria-valuemax={bounds.max}
        aria-valuenow={width}
        tabIndex={0}
        className={styles.divider}
        onPointerDown={onDividerPointerDown}
        onPointerMove={onDividerPointerMove}
        onPointerUp={onDividerPointerUp}
        onPointerCancel={onDividerPointerUp}
        onKeyDown={onDividerKeyDown}
      />
      {shown.map((id) => {
        if (id === 'ai') {
          return (
            <section key={id} className={styles.panel}>
              <div className={styles.head}>
                <h2 className={styles.title}>{val({ key: 'canvasBlocks.panels.ai' })}</h2>
                <span ref={setAiActions} className={styles.actions} />
              </div>
              <div className={styles.body}>
                <DockActionsSlot.Provider value={aiActions}>{renderAi?.()}</DockActionsSlot.Provider>
              </div>
            </section>
          );
        }
        const { Component } = PANELS[id];
        // Figma B Inspector: Properties, Layers and Pages are tabs of one column, not stacked panels.
        return (
          <section key={id} className={styles.panel} aria-label={val({ key: PANELS[id].titleKey })}>
            <div className={styles.tabs}>
              <SegmentedControl<RightPanelId>
                ariaLabel={val({ key: 'canvasBlocks.toolbar.inspector' })}
                value={id}
                options={INSPECTOR_TABS.map((tab) => ({ value: tab, label: val({ key: PANELS[tab as Exclude<RightPanelId, 'ai'>].titleKey }) }))}
                onChange={showInspectorTab}
              />
            </div>
            <div className={styles.body}>
              <Suspense fallback={<PageLoading />}>
                <Component />
              </Suspense>
            </div>
          </section>
        );
      })}
    </div>
  );
}
