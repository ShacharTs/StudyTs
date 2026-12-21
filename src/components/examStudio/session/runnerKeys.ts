/** What a key press means in a running session. Escape always counts; the rest wait while the student types or a dialog is up. */
import type { ExamBankQuestion } from '@core/shared/examBank';
import { markForKey, type Mark } from '../shared/markKeys';

export type RunnerKeyAction =
  | { kind: 'escape' }
  | { kind: 'mark'; mark: Mark }
  | { kind: 'next' }
  | { kind: 'pick'; letter: string }
  | { kind: 'enter' };

const KEY_PICK = /^[1-9]$/;

// A checkbox takes no text, so its keys stay with the session.
function isTyping(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return ['TEXTAREA', 'INPUT', 'SELECT'].includes(element?.tagName ?? '') && (element as HTMLInputElement).type !== 'checkbox';
}

const hasModifier = (event: KeyboardEvent) => event.ctrlKey || event.metaKey || event.altKey;

// 1-9 pick an option of a multiple-choice question; on an open question, or past the last option, they do nothing.
function pickAction(key: string, question: ExamBankQuestion): RunnerKeyAction | null {
  if (question.type === 'openEnded') return null;
  const letter = Object.keys(question.options ?? {})[Number(key) - 1];
  return letter === undefined ? null : { kind: 'pick', letter };
}

export function runnerKeyAction(event: KeyboardEvent, question: ExamBankQuestion, blocked: boolean): RunnerKeyAction | null {
  if (event.key === 'Escape') return { kind: 'escape' };
  if (blocked || isTyping(event.target) || hasModifier(event)) return null;
  const mark = markForKey(event.key);
  if (mark) return { kind: 'mark', mark };
  if (event.key.toLowerCase() === 'n') return { kind: 'next' };
  if (KEY_PICK.test(event.key)) return pickAction(event.key, question);
  return event.key === 'Enter' ? { kind: 'enter' } : null;
}
