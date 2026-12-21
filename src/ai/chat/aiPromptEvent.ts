import type { CourseFileSelection } from '@core/shared/courseFiles';

/** Lets shortcuts open the AI panel with a draft prompt or a saved attachment. */
export const AI_PROMPT_EVENT = 'studyts:ai-prompt';

export interface AiPromptRequest {
  prompt: string;
  file?: CourseFileSelection;
}

export function requestAiPrompt(prompt: string, file?: CourseFileSelection): void {
  window.dispatchEvent(new CustomEvent<AiPromptRequest>(AI_PROMPT_EVENT, { detail: { prompt, file } }));
}

/** Calls the handler for each request and returns the unsubscribe function. */
export function onAiPromptRequest(handler: (prompt: string, file?: CourseFileSelection) => void): () => void {
  const listener = (e: Event) => {
    const { prompt, file } = (e as CustomEvent<AiPromptRequest>).detail;
    handler(prompt, file);
  };
  window.addEventListener(AI_PROMPT_EVENT, listener);
  return () => window.removeEventListener(AI_PROMPT_EVENT, listener);
}
