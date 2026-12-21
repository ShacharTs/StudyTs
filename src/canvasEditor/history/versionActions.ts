// What the Earlier versions menu does: show a version read-only, or restore one as a single undo step.
import { useCanvasStore } from '@canvasStore';
import { announceSceneChanged } from '@core/canvasBlocks/sceneChangedEvent';
import { closeVersionPreview, flushAllSaves, showVersionPreview } from '../saving/sceneSaving';
import { postRestore, readVersion, type VersionSummary } from './versionHistoryApi';
import { useVersionPreview } from './versionPreviewStore';

// Pending edits are saved first, so the lecture put aside for the preview is the one the server holds.
export async function previewVersion(sceneId: string, version: VersionSummary): Promise<void> {
  await flushAllSaves();
  const { doc } = await readVersion(sceneId, version.id);
  if (useCanvasStore.getState().sceneId === sceneId) showVersionPreview(doc, version);
}

// The server keeps the current state as a version, then writes the chosen one; the open editor reloads it through
// the same path as an AI edit, so Ctrl+Z brings back what was there before the restore.
export async function restoreVersion(sceneId: string, version: VersionSummary): Promise<void> {
  closeVersionPreview();
  try {
    await flushAllSaves();
    await postRestore(sceneId, version.id);
    useVersionPreview.setState({ notice: 'restored' });
    announceSceneChanged(sceneId);
  } catch {
    useVersionPreview.setState({ notice: 'restoreError' });
  }
}

export function dismissRestoreNotice(): void {
  useVersionPreview.setState({ notice: null });
}
