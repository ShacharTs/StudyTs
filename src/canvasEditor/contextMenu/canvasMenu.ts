import { useCanvasStore, pasteClipboard, addObject } from '@canvasStore';
import { centerPage } from '../viewport/pageViewport';
import { spawnAtPoint } from '../interaction/drawTools';
import { requestTextEdit } from '../objectViews/textEditRequest';
import { AI_TEXT } from '@i18n';
import { describePage } from '@ai/context/selectionSummary';
import { requestAiPrompt } from '@ai/chat/aiPromptEvent';
import type { MenuAnchor, MenuEntry, MenuItem } from './contextMenuStore';

const STICKY_PROPS = { variant: 'sticky', text: 'Note' };

function selectAll(): void {
  const s = useCanvasStore.getState();
  const page = s.doc.pages.find((p) => p.id === s.currentPageId) ?? s.doc.pages[0];
  s.select(page ? [...page.objects] : []);
}

function zoomToFit(): void {
  const s = useCanvasStore.getState();
  const pageIndex = Math.max(0, s.doc.pages.findIndex((p) => p.id === s.currentPageId));
  centerPage(s.doc.pages, pageIndex);
}

// Creates a text object at the click position, or on the current page when there is none.
function addTextAt(label: string, anchor?: MenuAnchor, props?: Record<string, unknown>): MenuItem {
  return {
    label,
    run: () => {
      if (anchor) {
        spawnAtPoint(anchor.pageId, 'text', anchor.xMm, anchor.yMm, props);
        return;
      }
      const obj = addObject('text', props ? { props } : {});
      if (!props?.text) requestTextEdit(obj.id);
      useCanvasStore.getState().select([obj.id]);
    },
  };
}

// Creates an object where the menu was opened (its top-left at the click), or on the current page without a click point.
function addAtAnchor(label: string, type: 'shape' | 'node' | 'formula', anchor?: MenuAnchor, props?: Record<string, unknown>): MenuItem {
  return {
    label,
    run: () => {
      const at = anchor ? { x: anchor.xMm, y: anchor.yMm } : {};
      const obj = addObject(type, { ...at, ...(props ? { props } : {}) }, anchor?.pageId);
      useCanvasStore.getState().select([obj.id]);
    },
  };
}

function historyItems(): MenuEntry[] {
  const s = useCanvasStore.getState();
  return [
    { label: 'Undo', disabled: s.history.past.length === 0, run: () => useCanvasStore.getState().undo() },
    { label: 'Redo', disabled: s.history.future.length === 0, run: () => useCanvasStore.getState().redo() },
    null,
  ];
}

type Translate = (input?: unknown) => string;

// One "Ask AI" entry with a pick-list of what to do to the page; picking opens the AI panel with a ready prompt (not sent).
function askAiPageEntry(val: Translate): MenuItem {
  const ask = (label: unknown, prompt: unknown): MenuItem => ({
    label: val(label),
    run: () => requestAiPrompt(`${val(prompt)}

${describePage()}`),
  });
  return {
    label: val(AI_TEXT.askAi),
    submenu: [
      ask(AI_TEXT.askAiCustom, AI_TEXT.askAiCustomPrompt),
      ask(AI_TEXT.askAiTidy, AI_TEXT.askAiTidyPrompt),
      ask(AI_TEXT.quickFixPage, AI_TEXT.quickFixPagePrompt),
      ask(AI_TEXT.askAiExplainPage, AI_TEXT.askAiExplainPagePrompt),
    ],
  };
}

/** Actions for the empty canvas. */
export function buildCanvasMenu(val: Translate, anchor?: MenuAnchor): MenuEntry[] {
  return [
    askAiPageEntry(val),
    null,
    ...historyItems(),
    { label: 'Paste', run: pasteClipboard },
    null,
    addTextAt('Add text box', anchor),
    addTextAt('Add sticky note', anchor, STICKY_PROPS),
    addAtAnchor('Add shape', 'shape', anchor, { shape: 'rect' }),
    addAtAnchor('Add state node', 'node', anchor),
    addAtAnchor('Add formula', 'formula', anchor, { latex: '', display: false, fontSize: 16 }),
    null,
    { label: 'Select all', run: selectAll },
    { label: 'Zoom to Fit', run: zoomToFit },
  ];
}
