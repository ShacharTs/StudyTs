import { Redo2, Undo2 } from 'lucide-react';
import { useCanvasStore } from '@canvasStore';
import { useTranslation } from '@i18n';
import { IconButton } from '../../components/designNext/ui/IconButton';
import { CanvasContextBar } from '../../components/designNext/canvas/CanvasContextBar';
import { SaveButton } from '../tabs/SaveButton';
import { TextTools } from './TextTools';
import { ShapeTools } from './ShapeTools';
import { EquationTools } from './EquationTools';
import { InsertTools } from './InsertTools';
import { MoreMenu } from './MoreMenu';
import { VersionHistoryButton } from '../history/VersionHistoryButton';
import styles from './CanvasToolbar.module.css';
import { hasShapeFormatTarget } from '../tabs/shapeGroupKeys';

type CanvasToolbarMode = 'text' | 'shape' | 'equation';

// Figma CanvasToolbar `Mode`: a selected formula shows equation tools, a shape-like object shape tools, anything else text tools.
function useToolbarMode(): CanvasToolbarMode {
  return useCanvasStore((s) => {
    const selected = s.selectedIds.flatMap((id) => (s.doc.objects[id] ? [s.doc.objects[id]] : []));
    if (selected.length > 0 && selected.every((o) => o.type === 'formula')) return 'equation';
    return hasShapeFormatTarget(selected) ? 'shape' : 'text';
  });
}

/**
 * Figma 01.8 CanvasToolbar: one 40px row in place of the tab row and the ribbon.
 * Undo / Redo, the tools for the selection, More (File, Layout, Arrange), then Save and Authoring / Reading.
 * Reading shows only the trailing pair, so the page reads without chrome.
 */
export function CanvasToolbar({ reading = false }: { reading?: boolean }) {
  const { val } = useTranslation();
  const mode = useToolbarMode();
  const canUndo = useCanvasStore((s) => s.history.past.length > 0);
  const canRedo = useCanvasStore((s) => s.history.future.length > 0);

  return (
    // id kept: the page text treats focus moving into #ribbon-bar as staying on its selection.
    // Buttons cancel mousedown so a click does not move focus off the page text; selects keep focus to be used.
    <div
      id="ribbon-bar"
      role="toolbar"
      aria-label={val({ key: 'canvasBlocks.toolbar.label' })}
      className={`${styles.bar} print-hide`}
      data-mode={mode}
      onMouseDown={(e) => { if ((e.target as Element).closest('button')) e.preventDefault(); }}
    >
      <div className={styles.lead}>
      {!reading && (
        <>
          <IconButton icon={Undo2} label={val({ key: 'canvasBlocks.toolbar.undo' })} disabled={!canUndo} onClick={() => useCanvasStore.getState().undo()} />
          <IconButton icon={Redo2} label={val({ key: 'canvasBlocks.toolbar.redo' })} disabled={!canRedo} onClick={() => useCanvasStore.getState().redo()} />
          <span className={styles.divider} aria-hidden="true" />
          {mode === 'text' && (
            <>
              <TextTools />
              <span className={styles.divider} aria-hidden="true" />
              <InsertTools />
            </>
          )}
          {mode === 'shape' && <ShapeTools />}
          {mode === 'equation' && <EquationTools />}
          <MoreMenu />
        </>
      )}
      </div>
      <div className={styles.trailing}>
        <VersionHistoryButton />
        <SaveButton />
        <CanvasContextBar />
      </div>
    </div>
  );
}
