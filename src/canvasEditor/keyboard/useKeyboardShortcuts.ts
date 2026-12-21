import { useEffect } from 'react';
import {
  useCanvasStore,
  addObject,
  removeObjects,
  copySelection,
  pasteClipboard,
  duplicateSelection,
  groupSelection,
  ungroupSelection,
  patchObjectCommand,
  compositeCommand,
  type SceneObject,
} from '@canvasStore';
import { requestPrint } from '../shell/requestPrint';
import { closeVersionPreview, saveNow } from '../saving/sceneSaving';
import { computeCollectiveDelta } from '../interaction/useObjectDrag';
import { refitCurrentPage } from '../viewport/pageViewport';
import { insertEquation } from '../page/body/insertEquation';
import { requestFormulaEdit } from '../objectViews/formulaEditRequest';
import { isPreviewingVersion } from '../history/versionPreviewStore';
import { isTypingTarget } from '@core/shared/keyboardTargets';

type ShortcutAction =
  | 'undo'
  | 'redo'
  | 'copy'
  | 'paste'
  | 'duplicate'
  | 'group'
  | 'ungroup'
  | 'selectAll'
  | 'clearSelection'
  | 'nudgeUp'
  | 'nudgeDown'
  | 'nudgeLeft'
  | 'nudgeRight'
  | 'nudgeUpLarge'
  | 'nudgeDownLarge'
  | 'nudgeLeftLarge'
  | 'nudgeRightLarge'
  | 'save'
  | 'print'
  | 'delete'
  | 'fitPage'
  | 'equation';

interface KeyLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey?: boolean;
}

// Physical key (`code`) + modifier mapping, so it works on any keyboard layout.
const MOD_KEYS: Record<string, ShortcutAction> = {
  KeyY: 'redo',
  KeyC: 'copy',
  KeyV: 'paste',
  KeyD: 'duplicate',
  KeyA: 'selectAll',
  KeyS: 'save',
  KeyP: 'print',
};

const PLAIN_KEYS: Record<string, ShortcutAction> = {
  Delete: 'delete',
  Backspace: 'delete',
  ArrowUp: 'nudgeUp',
  ArrowDown: 'nudgeDown',
  ArrowLeft: 'nudgeLeft',
  ArrowRight: 'nudgeRight',
  // Fit the page to the view, the same as the status bar Fit control.
  '0': 'fitPage',
};

const SHIFT_ARROWS: Record<string, ShortcutAction> = {
  ArrowUp: 'nudgeUpLarge',
  ArrowDown: 'nudgeDownLarge',
  ArrowLeft: 'nudgeLeftLarge',
  ArrowRight: 'nudgeRightLarge',
};

function plainKeyAction(e: KeyLike): ShortcutAction | null {
  if (e.key === 'Escape') return 'clearSelection';
  if (e.shiftKey && SHIFT_ARROWS[e.key]) return SHIFT_ARROWS[e.key];
  return PLAIN_KEYS[e.key] ?? null;
}

function modKeyAction(e: KeyLike): ShortcutAction | null {
  if (e.code === 'KeyZ') return e.shiftKey ? 'redo' : 'undo';
  if (e.code === 'KeyG') return e.shiftKey ? 'ungroup' : 'group';
  return MOD_KEYS[e.code] ?? null;
}

export function shortcutAction(e: KeyLike): ShortcutAction | null {
  if (e.ctrlKey || e.metaKey) return modKeyAction(e);
  // Alt+= (and Alt+Shift+= which gives '+') starts an equation: the physical key is what matters, not the layout character.
  if (e.altKey && (e.code === 'Equal' || e.key === '=' || e.key === '+')) return 'equation';
  return plainKeyAction(e);
}

/** Actions that also make sense while typing in a field (they never edit the field's own text). */
// Alt+= also works while the page text has focus; the window listener skips it when the text editor already handled the key.
const GLOBAL_WHILE_EDITING = new Set<ShortcutAction>(['save', 'print', 'equation']);

function anchorClosure(startIds: string[], allObjects: Record<string, SceneObject>): Set<string> {
  const closure = new Set(startIds);
  let grew = true;
  while (grew) {
    grew = false;
    for (const obj of Object.values(allObjects)) {
      if (obj.anchorId && closure.has(obj.anchorId) && !closure.has(obj.id)) {
        closure.add(obj.id);
        grew = true;
      }
    }
  }
  return closure;
}

// The page the user is on, else the first one.
function currentPageOf(state: ReturnType<typeof useCanvasStore.getState>) {
  const pageId = state.currentPageId ?? state.doc.pages[0]?.id;
  return state.doc.pages.find((p) => p.id === pageId);
}

// Orientation and paper size with their defaults.
const layoutOf = (page: ReturnType<typeof currentPageOf>) => ({ orientation: page?.orientation ?? 'portrait', paperSize: page?.paperSize ?? 'A4' });

function selectAll(): boolean {
  const state = useCanvasStore.getState();
  const page = currentPageOf(state);
  if (!page) return false;
  const hits = page.objects
    .map((id) => state.doc.objects[id])
    .filter((o): o is NonNullable<typeof o> => Boolean(o && o.type !== 'edge' && !o.hidden))
    .map((o) => o.id);
  state.select(hits);
  return true;
}

type CanvasState = ReturnType<typeof useCanvasStore.getState>;

// The selection and everything anchored to it, minus locked objects, with where each one starts.
function nudgeOrigins(state: CanvasState): { id: string; x: number; y: number }[] {
  const closure = anchorClosure(state.selectedIds, state.doc.objects);
  return [...closure]
    .map((id) => state.doc.objects[id])
    .filter((o): o is NonNullable<typeof o> => Boolean(o) && !o.locked)
    .map((o) => ({ id: o.id, x: o.x, y: o.y }));
}

function nudge(dx: number, dy: number): boolean {
  const state = useCanvasStore.getState();
  if (state.selectedIds.length === 0) return false;
  const origins = nudgeOrigins(state);
  if (origins.length === 0) return false;

  const { orientation, paperSize } = layoutOf(currentPageOf(state));
  const clamped = computeCollectiveDelta(origins, state.doc.objects, dx, dy, orientation, paperSize);
  if (clamped.dx === 0 && clamped.dy === 0) return false;

  const cmds = origins.map((origin) => patchObjectCommand(origin.id, { x: origin.x, y: origin.y }, { x: origin.x + clamped.dx, y: origin.y + clamped.dy }, 'Nudge'));
  state.commit(compositeCommand('Nudge', cmds, 'nudge-selection'));
  for (const origin of origins) {
    state._api.patchRaw(origin.id, { x: origin.x + clamped.dx, y: origin.y + clamped.dy });
  }
  return true;
}

// Same path as the Equation button: inline on the page text when it has focus, else a floating formula opened for typing.
function startEquation(): void {
  if (insertEquation('')) return;
  const obj = addObject('formula', { props: { latex: '', display: false, fontSize: 16 } });
  requestFormulaEdit(obj.id);
  useCanvasStore.getState().select([obj.id]);
}

const HANDLERS: Record<ShortcutAction, () => boolean> = {
  undo: () => (useCanvasStore.getState().undo(), true),
  redo: () => (useCanvasStore.getState().redo(), true),
  save: () => (void saveNow(), true),
  print: () => (requestPrint(), true),
  paste: () => (pasteClipboard(), true),
  duplicate: () => (duplicateSelection(), true),
  group: () => (groupSelection(), true),
  ungroup: () => (ungroupSelection(), true),
  selectAll: () => selectAll(),
  clearSelection: () => (useCanvasStore.getState().clearSelection(), true),
  nudgeUp: () => nudge(0, -1),
  nudgeDown: () => nudge(0, 1),
  nudgeLeft: () => nudge(-1, 0),
  nudgeRight: () => nudge(1, 0),
  nudgeUpLarge: () => nudge(0, -10),
  nudgeDownLarge: () => nudge(0, 10),
  nudgeLeftLarge: () => nudge(-10, 0),
  nudgeRightLarge: () => nudge(10, 0),
  copy: () => {
    if (useCanvasStore.getState().selectedIds.length === 0) return false;
    copySelection();
    return true;
  },
  fitPage: () => (refitCurrentPage(), true),
  equation: () => (startEquation(), true),
  delete: () => {
    const { selectedIds, doc } = useCanvasStore.getState();
    // Locked objects stay until they are unlocked.
    const removable = selectedIds.filter((id) => !doc.objects[id]?.locked);
    if (removable.length === 0) return false;
    removeObjects(removable);
    return true;
  },
};

// A key handled elsewhere is skipped. While an earlier version is shown no hotkey edits it; Escape goes back to the lecture.
function skipKey(e: KeyboardEvent): boolean {
  if (e.defaultPrevented) return true;
  if (!isPreviewingVersion()) return false;
  if (e.key === 'Escape') closeVersionPreview();
  return true;
}

/** Global editor hotkeys: Delete/Backspace, Ctrl/Cmd + C V Z Y S P D G A, Arrows. */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (skipKey(e)) return;
      const action = shortcutAction(e);
      if (!action) return;
      if (isTypingTarget(e.target) && !GLOBAL_WHILE_EDITING.has(action)) return;
      if (HANDLERS[action]()) e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
