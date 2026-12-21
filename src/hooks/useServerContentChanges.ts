import { useEffect, useRef } from 'react';
import { announceSceneChanged } from '@core/canvasBlocks/sceneChangedEvent';
import { subscribeServerEvents } from '@core/serverEventStream';

/** Calls onChange whenever the server reports course data changed outside the UI. The stream reconnects on its own. */
export function useServerContentChanges(onChange: () => void): void {
  // One stream for the app's life: a new onChange each render must not reconnect (and drop events meanwhile).
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => {
    return subscribeServerEvents('/api/content-changes', () => latest.current());
  }, []);
}

// An open lecture reloads in place, so an MCP edit becomes one undo step; any other page reloads whole.
export function reloadOpenContent(openSceneId: string | null, reloadPage: () => void): void {
  if (openSceneId) announceSceneChanged(openSceneId);
  else reloadPage();
}
