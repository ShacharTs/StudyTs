import type { AiMessage } from '@core/shared/aiTypes';
import { STORAGE_KEYS } from '@core/shared/storageKeys';
import { readJsonPref, removePref, writeJsonPref } from '@core/shared/prefs';

/** A chat turn that was still running: what to send the model to carry on if the page reloads. */
export interface PendingTurn {
  prompt: string;
  /** The user message as it enters the saved history (prompt plus any attached file). */
  userText: string;
  messages: AiMessage[];
  savedAt: number;
}

const STORAGE_KEY = STORAGE_KEYS.aiPendingTurn;
// A turn older than this was abandoned, not interrupted; resuming it would surprise the user.
const MAX_AGE_MS = 30 * 60 * 1000;

// Quota or blocked storage: the turn still runs, it just cannot survive a reload.
export function savePendingTurn(turn: Omit<PendingTurn, 'savedAt'>): void {
  writeJsonPref(STORAGE_KEY, { ...turn, savedAt: Date.now() });
}

export function loadPendingTurn(): PendingTurn | null {
  const turn = readJsonPref<PendingTurn | null>(STORAGE_KEY, null);
  return turn && Date.now() - turn.savedAt <= MAX_AGE_MS && Array.isArray(turn.messages) ? turn : null;
}

export function clearPendingTurn(): void {
  removePref(STORAGE_KEY);
}
