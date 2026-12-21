// Keyboard helpers shared by every shortcut handler, so each check has a single copy.

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'MATH-FIELD']);

// True when a key event belongs to a text field: shortcuts must not hijack typing there.
// A math field types inside its own shadow input, so the event shows up as the <math-field> host.
// Duck-typed on purpose: tests and synthetic events pass plain objects with tagName/isContentEditable.
export function isTypingTarget(target: EventTarget | null): boolean {
  const node = target as { tagName?: unknown; isContentEditable?: unknown } | null;
  if (!node) return false;
  return node.isContentEditable === true || (typeof node.tagName === 'string' && TYPING_TAGS.has(node.tagName));
}

// Mac keyboards show ⌘ where others show Ctrl.
export const isMac = (): boolean => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || '');
