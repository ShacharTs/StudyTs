import { useEffect, useState } from 'react';
import { SCENE_CHANGED_EVENT } from '@core/canvasBlocks/sceneChangedEvent';
import { loadDocFromServer, createDoc, convertSceneToDocState, useCanvasStore } from '@canvasStore';
import { applyExternalDoc, loadDocWithoutAutosave } from './sceneSaving';
import { errorMessage } from '@core/shared/valueHelpers';
import { discardVersionPreview } from '../history/versionPreviewStore';

export async function fetchFallbackSceneDoc(sceneId: string) {
  try {
    const res = await fetch(`/api/canvas-editor/scene?sceneId=${encodeURIComponent(sceneId)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.scene ? convertSceneToDocState(data.scene) : null;
  } catch {
    return null;
  }
}

// Reloads the open scene after an outside change without a loading screen; a failed fetch keeps what is shown.
async function reloadInPlace(sceneId: string): Promise<void> {
  const doc = await loadDocFromServer(sceneId).catch(() => null);
  if (doc && useCanvasStore.getState().sceneId === sceneId) applyExternalDoc(doc);
}

export function useSceneLoad(sceneId: string): { loading: boolean; error: string | null } {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onChanged = (e: Event) => {
      if ((e as CustomEvent<{ sceneId?: string }>).detail?.sceneId === sceneId) void reloadInPlace(sceneId);
    };
    window.addEventListener(SCENE_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(SCENE_CHANGED_EVENT, onChanged);
  }, [sceneId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    discardVersionPreview();
    useCanvasStore.getState().setSceneId(sceneId);

    loadDocFromServer(sceneId)
      .then(async (doc) => {
        if (cancelled) return;
        if (doc) {
          loadDocWithoutAutosave(doc);
          setLoading(false);
          return;
        }

        const fallback = await fetchFallbackSceneDoc(sceneId);
        if (cancelled) return;
        loadDocWithoutAutosave(fallback ?? createDoc());
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errorMessage(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sceneId]);

  return { loading, error };
}
