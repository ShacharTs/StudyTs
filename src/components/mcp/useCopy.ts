import { useState } from 'react';

const COPIED_RESET_MS = 2000;

export type CopyState = 'idle' | 'copied' | 'failed';

// Copies text to the clipboard and says so for two seconds; 'failed' stays until the next try.
export function useCopy(text: string) {
  const [state, setState] = useState<CopyState>('idle');
  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => {
        setState('copied');
        setTimeout(() => setState('idle'), COPIED_RESET_MS);
      },
      () => setState('failed'),
    );
  };
  return { state, copy };
}
