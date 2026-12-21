import './print.css';
import { CanvasToolbar } from './toolbar/CanvasToolbar';
import { BottomToolbar } from './shell/BottomToolbar';
import { useSceneLoad } from './saving/useSceneLoad';
import { useSceneAutosave } from './saving/sceneSaving';
import { useKeyboardShortcuts } from './keyboard/useKeyboardShortcuts';
import { ContextMenuHost } from './contextMenu/ContextMenuHost';
import { useGridPreferenceSync } from './view/viewPreferences';
import { useCanvasStore } from '@canvasStore';
import { usePublishAppViewContext } from '../ai/context/usePublishAppViewContext';
import { useRegisterViewCommands } from '../ai/context/viewCommands';
import { useEffect, useMemo, type ReactNode } from 'react';
import { StatusBar } from '../components/designNext/canvas/StatusBar';
import { useReadingMode } from '../components/designNext/canvas/readingModeStore';
import { PageRuler } from './ruler/PageRuler';
import styles from './CanvasApp.module.css';
import { Viewport } from './viewport/Viewport';
import { RightDock } from '../components/designNext/canvas/RightDock';
import { VersionPreviewBar } from './history/VersionPreviewBar';
import { useVersionPreview } from './history/versionPreviewStore';
import { preloadMathliveWhenIdle } from './objectViews/mathliveLoader';

interface CanvasViewportRowProps {
  chromeHidden: boolean;
  previewing: boolean;
  renderAiPanel?: () => ReactNode;
}

// An earlier version is shown read-only: presses on the page are caught before they select, move or type.
// Wheel scrolling and zoom are not presses, so the version can still be read page by page.
const blockPress = (e: React.SyntheticEvent) => {
  e.preventDefault();
  e.stopPropagation();
};
const PREVIEW_GUARD = {
  'data-version-preview': 'true',
  onPointerDownCapture: blockPress,
  onDoubleClickCapture: blockPress,
  onContextMenuCapture: blockPress,
};

// The viewport and right dock share one row below the toolbar, so the toolbar and ruler span the whole canvas width.
// Figma 05 Canvas: the tool dock floats at the bottom centre of the page area, over the viewport.
function CanvasViewportRow({ chromeHidden, previewing, renderAiPanel }: CanvasViewportRowProps) {
  return (
    <div className={styles.body}>
      <div className={styles.stage} {...(previewing ? PREVIEW_GUARD : {})}>
        <Viewport />
        {!chromeHidden && <BottomToolbar />}
      </div>
      {!chromeHidden && <RightDock renderAi={renderAiPanel} />}
    </div>
  );
}

interface CanvasAppProps {
  sceneId: string;
  renderAiPanel?: () => ReactNode;
}

export function CanvasApp({ sceneId, renderAiPanel }: CanvasAppProps) {
  const { loading, error } = useSceneLoad(sceneId);
  useSceneAutosave();
  useKeyboardShortcuts();
  useGridPreferenceSync();
  // The formula editor is not needed to open a lecture; it loads in idle time after.
  useEffect(() => preloadMathliveWhenIdle(), []);

  // Reading: the toolbar's tools and the right dock are left out so the page can be read without chrome.
  const previewing = useVersionPreview((s) => s.version !== null);
  const chromeHidden = useReadingMode() || previewing;
  // Reading shows no panels, so a leftover selection frame would hang on the page with nothing to act on it.
  useEffect(() => {
    if (chromeHidden) useCanvasStore.getState().select([]);
  }, [chromeHidden]);
  const currentPageId = useCanvasStore((s) => s.currentPageId);
  const selectedCount = useCanvasStore((s) => s.selectedIds.length);
  const undo = useCanvasStore((s) => s.undo);
  const redo = useCanvasStore((s) => s.redo);

  usePublishAppViewContext({ kind: 'canvas', sceneId, pageId: currentPageId, selectedCount });
  useRegisterViewCommands(useMemo(() => ({ undo, redo }), [undo, redo]));

  if (loading) {
    return <div className={styles.app} dir="ltr" data-testid="canvas-app-root">Loading…</div>;
  }

  return (
    <div className={`${styles.app} canvasPrintApp`} dir="ltr" data-testid="canvas-app-root">
      {error && <div className={styles.loadError}>Couldn't load this document: {error}</div>}
      <div className={`${styles.topbar} canvasPrintStage`}>
        <div className={`${styles.center} canvasPrintStage`}>
          <CanvasToolbar reading={chromeHidden} />
          {/* Inside the centre column so the viewport still sizes and centres the page on its own. */}
          <VersionPreviewBar />
          {!chromeHidden && <PageRuler />}
          <CanvasViewportRow chromeHidden={chromeHidden} previewing={previewing} renderAiPanel={renderAiPanel} />
        </div>
      </div>
      <StatusBar />
      <ContextMenuHost />
    </div>
  );
}
