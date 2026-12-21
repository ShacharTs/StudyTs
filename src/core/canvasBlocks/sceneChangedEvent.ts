/** Fired on window when the AI (assistant or MCP tool) rewrites a scene, so an open editor reloads it instead of re-saving a stale copy. */
export const SCENE_CHANGED_EVENT = 'studyts:scene-changed';

export function announceSceneChanged(sceneId: string): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SCENE_CHANGED_EVENT, { detail: { sceneId } }));
}
