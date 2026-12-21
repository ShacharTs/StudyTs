export type PlayerKeyAction = 'toggle' | 'prev' | 'next' | 'fullscreen';

const FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
// These already act on Space themselves, so the player must not handle it a second time.
const SPACE_OWNERS = new Set(['BUTTON', 'A']);
const SPACE_ROLES = new Set(['slider', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'radio', 'checkbox', 'option']);

/** Pure. What a key press means for the player, given the element that has focus. Null means leave the key alone. */
export function playerKeyAction(key: string, targetTag: string, targetRole: string | null): PlayerKeyAction | null {
  if (FIELDS.has(targetTag)) return null;
  if (key === '[') return 'prev';
  if (key === ']') return 'next';
  if (key === 'f' || key === 'F') return 'fullscreen';
  if (key === ' ') return SPACE_OWNERS.has(targetTag) || (targetRole !== null && SPACE_ROLES.has(targetRole)) ? null : 'toggle';
  return null;
}
