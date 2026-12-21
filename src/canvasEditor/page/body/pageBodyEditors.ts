import type { Editor } from '@tiptap/react';
import type { Mark } from '@tiptap/pm/model';

// Live editors by page, so a click on empty paper can move the caret into the body of that page.
const editors = new Map<string, Editor>();

// The ribbon may mount before the editable body registers (or a page switch swaps it), so it re-reads on every change.
export function registerPageBodyEditor(pageId: string, editor: Editor): void {
  editors.set(pageId, editor);
  activeListeners.forEach((listen) => listen());
}

export function unregisterPageBodyEditor(pageId: string, editor: Editor): void {
  if (editors.get(pageId) !== editor) return;
  editors.delete(pageId);
  activeListeners.forEach((listen) => listen());
}

/** Puts focus back in the active page text without moving its selection, so typing after a ribbon select goes to the text. */
export function refocusActiveBody(): void {
  const editor = activeBodyPageId ? editors.get(activeBodyPageId) : undefined;
  // view.focus, not commands.focus: it is synchronous and does not scroll the page to the caret.
  if (editor && editor.isEditable) editor.view.focus();
}

export function getPageBodyEditor(pageId: string): Editor | undefined {
  return editors.get(pageId);
}

/** Puts the caret at the end of the page body. Returns false when the page has no editable body. */
export function focusPageBody(pageId: string): boolean {
  const editor = editors.get(pageId);
  if (!editor || !editor.isEditable) return false;
  editor.commands.focus('end');
  return true;
}

// The page text the user is working in, kept while focus moves to the Home ribbon's size box, so the
// size can be set before typing. Cleared when focus goes anywhere else.
let activeBodyPageId: string | null = null;
const activeListeners = new Set<() => void>();

export function markBodyActive(pageId: string): void {
  if (activeBodyPageId === pageId) return;
  activeBodyPageId = pageId;
  activeListeners.forEach((listen) => listen());
}

export function releaseBodyActive(pageId: string): void {
  if (activeBodyPageId !== pageId) return;
  activeBodyPageId = null;
  activeListeners.forEach((listen) => listen());
}

export function getActiveBodyPageId(): string | null {
  return activeBodyPageId;
}

export function isBodyFocused(): boolean {
  return activeBodyPageId !== null;
}

export function subscribeBodyFocus(listener: () => void): () => void {
  activeListeners.add(listener);
  return () => activeListeners.delete(listener);
}

/** Tells the Home ribbon the page text changed (selection or size), so the size box shows the current value. */
export function notifyBodyChanged(): void {
  activeListeners.forEach((listen) => listen());
  // Formula sizes reach the DOM only after React redraws them, so read again once that has happened.
  window.setTimeout(() => activeListeners.forEach((listen) => listen()), 0);
}

const BODY_DEFAULT_PT = 12;

/** The size at the caret or selection of the active page text, in points; null when the selection mixes sizes, so the box shows blank like Word. */
export function getBodyFontPt(): number | null {
  // While a formula is the target, the box shows its size, not the text around it.
  const formula = getLastFormula();
  if (formula) return parseFloat(formula.style.fontSize) || BODY_DEFAULT_PT;
  const id = getActiveBodyPageId();
  const editor = id ? getPageBodyEditor(id) : undefined;
  if (!editor) return BODY_DEFAULT_PT;
  const { from, to, empty } = editor.state.selection;
  if (!empty) {
    const sizes = new Set<number>();
    editor.state.doc.nodesBetween(from, to, (node) => {
      if (!node.isText) return;
      const mark = node.marks.find((m) => m.type.name === 'textStyle');
      sizes.add(parseFloat(String(mark?.attrs.fontSize ?? '')) || BODY_DEFAULT_PT);
    });
    if (sizes.size > 1) return null;
  }
  return currentBodyPt(editor);
}

/** The size at the caret, or at the start of a selection, including marks set for the next typing. */
export function currentBodyPt(editor: Editor): number {
  const { state } = editor;
  const { selection } = state;
  // A selection takes the size of its first character. Its start can sit outside any paragraph (select all,
  // a triple click), where nodeAfter is the paragraph itself and has no marks, so find the first text node instead.
  let firstText: readonly Mark[] | undefined;
  if (!selection.empty) {
    state.doc.nodesBetween(selection.from, selection.to, (node) => {
      if (firstText) return false;
      if (node.isText) firstText = node.marks;
      return true;
    });
  }
  const marks = state.storedMarks ?? (selection.empty ? selection.$from.marks() : firstText ?? selection.$from.marks());
  const mark = marks.find((m) => m.type.name === 'textStyle');
  return parseFloat(String(mark?.attrs.fontSize ?? '')) || BODY_DEFAULT_PT;
}

// The formula the user was last in. Pressing a ribbon button moves focus off it, so the size still needs to find it.
let lastFormula: HTMLElement | null = null;

export function setLastFormula(el: HTMLElement | null): void {
  lastFormula = el;
  activeListeners.forEach((listen) => listen());
}

export function getLastFormula(): HTMLElement | null {
  return lastFormula && lastFormula.isConnected ? lastFormula : null;
}

// A formula inserted from a shortcut or ribbon opens its field on mount, so typing starts at once.
// The node view mounts after the transaction, so the request waits until then instead of racing the editor's selection.
let pendingInlineFocus = false;

export function requestInlineFormulaFocus(): void {
  pendingInlineFocus = true;
}

export function takeInlineFormulaFocus(): boolean {
  const was = pendingInlineFocus;
  pendingInlineFocus = false;
  return was;
}
