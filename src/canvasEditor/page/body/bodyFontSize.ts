import type { Editor } from '@tiptap/react';
import { currentBodyPt, getActiveBodyPageId, getLastFormula, getPageBodyEditor, notifyBodyChanged } from './pageBodyEditors';

/** Applies a point size to the selected page text (or the caret's next typing). False when no page text has focus. */
// Formulas the size applies to: those in the selection, the one beside the caret, or the one being edited.
function targetFormulaPositions(editor: Editor): number[] {
  const { from, to } = editor.state.selection;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement.closest<HTMLElement>('[data-inline-math]') : null;
  const focused = active ?? getLastFormula();
  const out: number[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'inlineMath') return;
    const end = pos + node.nodeSize;
    const inRange = pos >= from && end <= to;
    const beside = end === from || pos === to;
    const isFocused = focused !== null && editor.view.nodeDOM(pos) === focused;
    if (inRange || beside || isFocused) out.push(pos);
  });
  return out;
}

// A text mark does not reach a formula (an atom node), so the size is stored on the formula itself. Each formula steps from its own size.
function sizeFormulas(editor: Editor, size: (current: number) => number): void {
  const tr = editor.state.tr;
  for (const pos of targetFormulaPositions(editor)) {
    const node = tr.doc.nodeAt(pos);
    if (!node) continue;
    const current = parseFloat(String(node.attrs.fontSize ?? '')) || currentBodyPt(editor);
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, fontSize: `${size(current)}pt` });
  }
  if (tr.docChanged) editor.view.dispatch(tr);
}

export function applyBodyFontSize(pt: number, pageId?: string): boolean {
  const id = pageId ?? getActiveBodyPageId();
  const editor: Editor | undefined = id ? getPageBodyEditor(id) : undefined;
  if (!editor || !editor.isEditable) return false;
  editor.chain().setMark('textStyle', { fontSize: `${pt}pt` }).run();
  sizeFormulas(editor, () => pt);
  notifyBodyChanged();
  return true;
}

// Word's grow/shrink ladder: one click moves to the neighbouring size, so big text does not crawl up 1 pt at a time.
const FONT_STEPS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72];

/** The next size up (direction > 0) or down along the ladder; a size between steps snaps to the neighbour, past either end it stays put. */
export function nextFontStep(current: number, direction: number): number {
  const next = direction > 0 ? FONT_STEPS.find((s) => s > current) : [...FONT_STEPS].reverse().find((s) => s < current);
  return next ?? current;
}
