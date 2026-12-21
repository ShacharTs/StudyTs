import type { ViewMutationRecord } from '@tiptap/pm/view';

/**
 * Presses and keys from inside the math field stay with the field. ProseMirror would otherwise move the
 * caret out of the formula on the press, and the field would lose focus to a DIV in the text.
 */
export function inlineMathStopEvent({ event }: { event: Event }): boolean {
  return event.target instanceof Element && event.target.closest('math-field') !== null;
}

/**
 * Mathlive rewrites its own DOM while the user types. ProseMirror reading those changes back would
 * redraw the node and can hand focus away, so mutations inside the field are not the document's concern.
 */
export function inlineMathIgnoreMutation({ mutation }: { mutation: ViewMutationRecord }): boolean {
  const target = mutation.target;
  const element = target instanceof Element ? target : target.parentElement;
  return element !== null && element.closest('math-field') !== null;
}
