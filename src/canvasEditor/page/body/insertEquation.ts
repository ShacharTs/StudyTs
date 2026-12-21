import { useCanvasStore } from '@canvasStore';
import { getPageBodyEditor, requestInlineFormulaFocus } from './pageBodyEditors';

/**
 * Puts an equation into the current page's text as an inline TipTap math node, so it sits on the
 * text line like a word. Returns false when that page has no editable body, so the caller can fall
 * back to a floating formula instead of dropping the request.
 */
export function insertEquation(latex: string): boolean {
  const pageId = useCanvasStore.getState().currentPageId;
  const editor = getPageBodyEditor(pageId);
  if (!editor || !editor.isEditable) return false;
  // The new formula's node view takes focus on mount (see inlineMathNode), so typing starts in it at once.
  requestInlineFormulaFocus();
  editor.chain().focus('end').insertContent({ type: 'inlineMath', attrs: { latex } }).run();
  return true;
}
