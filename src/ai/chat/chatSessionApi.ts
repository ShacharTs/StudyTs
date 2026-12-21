import { apiJson } from '@core/apiClient';

/** Fired after the saved AI chat is deleted, so an open chat panel empties itself instead of saving the old messages again. */
export const AI_CHAT_CLEARED_EVENT = 'studyts:ai-chat-cleared';

// Deletes the saved chat row on the server, then tells any open chat panel. Throws when the server refuses or cannot be reached.
export async function deleteSavedChat(): Promise<void> {
  await apiJson('/api/chat-session', { method: 'DELETE' });
  window.dispatchEvent(new Event(AI_CHAT_CLEARED_EVENT));
}

// Calls `handler` after each delete; returns the unsubscribe function.
export function onSavedChatDeleted(handler: () => void): () => void {
  window.addEventListener(AI_CHAT_CLEARED_EVENT, handler);
  return () => window.removeEventListener(AI_CHAT_CLEARED_EVENT, handler);
}
