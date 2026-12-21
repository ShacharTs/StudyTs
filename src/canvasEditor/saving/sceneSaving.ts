import { useEffect } from 'react';
import { saveDoc, useCanvasStore, isValidDocShape, normalizeDocForEditor, replaceDocCommand, type DocState, type ObjectPatch } from '@canvasStore';
import { createAutosaver, type Autosaver } from '@canvasStore/persistence/autosaver';
import { stableStringify } from '@core/shared/stableJson';
import { isPreviewingVersion, useVersionPreview } from '../history/versionPreviewStore';
import type { VersionSummary } from '../history/versionHistoryApi';

const savers = new Map<string, Autosaver<DocState>>();

// What the server holds for each scene (as loaded or last saved), so a save of an equal document is skipped.
const persisted = new Map<string, string>();

async function saveIfChanged(sceneId: string, doc: DocState): Promise<void> {
  const text = stableStringify(doc);
  if (persisted.get(sceneId) === text) return;
  await saveDoc(sceneId, doc);
  persisted.set(sceneId, text);
}

function saverFor(sceneId: string): Autosaver<DocState> {
  let saver = savers.get(sceneId);
  if (!saver) {
    saver = createAutosaver<DocState>({
      save: (doc) => saveIfChanged(sceneId, doc),
      onStatus: (status, error) => useCanvasStore.getState().setSaveStatus(status, error),
    });
    savers.set(sceneId, saver);
  }
  return saver;
}

let silentWrite = false;

function withoutAutosave(write: () => void): void {
  silentWrite = true;
  try {
    write();
  } finally {
    silentWrite = false;
  }
}

/** Puts a server document into the editor without echoing it straight back as a save (which would rewrite what was just read). */
export function loadDocWithoutAutosave(doc: DocState): void {
  withoutAutosave(() => useCanvasStore.getState().loadDoc(doc));
  const { sceneId, doc: loaded } = useCanvasStore.getState();
  if (sceneId) persisted.set(sceneId, stableStringify(loaded));
}

// Shows an earlier version in place of the lecture, read-only: nothing is saved while it is shown, and the lecture,
// its undo history and page are put aside to come back unchanged.
export function showVersionPreview(doc: DocState, version: VersionSummary): void {
  if (!isValidDocShape(doc)) return;
  const state = useCanvasStore.getState();
  const stash = useVersionPreview.getState().stash ?? {
    doc: state.doc, history: state.history, currentPageId: state.currentPageId, selectedIds: state.selectedIds,
  };
  const shown = normalizeDocForEditor(doc);
  withoutAutosave(() => useCanvasStore.setState({ doc: shown, history: { past: [], future: [] }, currentPageId: shown.pages[0]?.id ?? '', selectedIds: [] }));
  useVersionPreview.setState({ version, stash });
}

// Puts the lecture back as it was before the preview.
export function closeVersionPreview(): void {
  const { stash } = useVersionPreview.getState();
  if (stash) withoutAutosave(() => useCanvasStore.setState(stash));
  useVersionPreview.setState({ version: null, stash: null });
}

// An outside change to the open scene (AI assistant, MCP tool) becomes one undo step instead of a fresh history.
// Like a load it sends no save; undoing or redoing it is a real edit and saves as usual.
export function applyExternalDoc(doc: DocState): void {
  closeVersionPreview();
  const { sceneId, doc: current, execute } = useCanvasStore.getState();
  if (!sceneId || !isValidDocShape(doc)) return;
  const next = normalizeDocForEditor(doc);
  const text = stableStringify(next);
  if (persisted.get(sceneId) === text || stableStringify(current) === text) return;
  // A pending save holds the pre-change copy and would write over the change; undo brings that copy back instead.
  savers.get(sceneId)?.cancel();
  withoutAutosave(() => execute(replaceDocCommand(current, next)));
  persisted.set(sceneId, text);
}

// A measured size (auto-fit of text, tables, formulas) is layout, not an edit: no undo step and no save of its own.
// Measurements differ per machine and font, so saving them would rewrite a lecture just by opening it;
// the fitted size is stored with the next real edit instead.
export function patchLayout(id: string, patch: ObjectPatch): void {
  withoutAutosave(() => useCanvasStore.getState()._api.patchRaw(id, patch));
}

// Queue a debounced save of `doc` under `sceneId`.
function scheduleSave(sceneId: string, doc: DocState): void {
  saverFor(sceneId).schedule(doc);
}

// Flushes a scene that was left and forgets its saver and last-saved text, so a session of many lectures holds no copies of them.
async function releaseScene(sceneId: string): Promise<void> {
  const saver = savers.get(sceneId);
  if (!saver) return;
  await saver.flush();
  if (savers.get(sceneId) === saver) savers.delete(sceneId);
  persisted.delete(sceneId);
}

/** Write every scene's pending change now (scene switch, unmount, page hide). */
export async function flushAllSaves(): Promise<void> {
  await Promise.all([...savers.values()].map((s) => s.flush()));
}

/** Manual save: write the current document immediately. */
export async function saveNow(): Promise<void> {
  const { sceneId, doc } = useCanvasStore.getState();
  if (!sceneId || isPreviewingVersion()) return;
  // An explicit save always goes out; the server still skips the write when nothing changed.
  persisted.delete(sceneId);
  const saver = saverFor(sceneId);
  saver.schedule(doc);
  await saver.flush();
}

/** Debounced auto-save of the open scene, flushed on scene switch, unmount and page hide. */
export function useSceneAutosave(): void {
  useEffect(() => {
    const unsubscribe = useCanvasStore.subscribe((state, prev) => {
      if (prev.sceneId && prev.sceneId !== state.sceneId) {
        void flushAllSaves();
        void releaseScene(prev.sceneId);
      }
      if (!silentWrite && !isPreviewingVersion() && state.sceneId && state.doc !== prev.doc && state.sceneId === prev.sceneId) {
        scheduleSave(state.sceneId, state.doc);
      }
    });
    const onHide = () => void flushAllSaves();
    window.addEventListener('pagehide', onHide);
    return () => {
      unsubscribe();
      window.removeEventListener('pagehide', onHide);
      void flushAllSaves();
    };
  }, []);
}
