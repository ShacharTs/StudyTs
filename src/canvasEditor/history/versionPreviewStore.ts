// Which earlier version the editor is showing instead of the lecture, and what it put aside to show it.
// A leaf module: the save path reads it to stay silent while a version is shown.
import { create } from 'zustand';
import type { EditorState } from '@canvasStore';
import type { VersionSummary } from './versionHistoryApi';

export type PreviewStash = Pick<EditorState, 'doc' | 'history' | 'currentPageId' | 'selectedIds'>;

// The outcome of the last restore, shown once under the toolbar.
export type RestoreNotice = 'restored' | 'restoreError' | null;

interface VersionPreviewState {
  version: VersionSummary | null;
  stash: PreviewStash | null;
  notice: RestoreNotice;
}

export const useVersionPreview = create<VersionPreviewState>(() => ({ version: null, stash: null, notice: null }));

export const isPreviewingVersion = (): boolean => useVersionPreview.getState().version !== null;

// Forgets the preview without putting the lecture back (the editor moved to another lecture).
export function discardVersionPreview(): void {
  if (isPreviewingVersion()) useVersionPreview.setState({ version: null, stash: null });
}
