import { useMemo, useRef, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useCanvasStore, compositeCommand, patchObjectCommand, type SceneObject } from '@canvasStore';
import { getBodyFontPt, isBodyFocused, refocusActiveBody, subscribeBodyFocus } from '../page/body/pageBodyEditors';
import { getBodyFormatKey, type BodyAlign, type BodyBlock } from '../page/body/bodyFormat';

// Same defaults and limits as the text schema in properties/schemas.ts.
export const DEFAULT_PT = 12;
export const MIN_PT = 6;
export const MAX_PT = 96;
const DEFAULT_ALIGN: BodyAlign = 'left';

/** The page text formatting at the caret, read back from the body editor. */
export interface BodyFormat {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  family: string | null;
  color: string | null;
  highlight: string | null;
  block: BodyBlock;
  align: BodyAlign | null;
  bullet: boolean;
  ordered: boolean;
}

const EMPTY_FORMAT: BodyFormat = {
  bold: false, italic: false, underline: false, strike: false, family: null, color: null,
  highlight: null, block: 'normal', align: null, bullet: false, ordered: false,
};

export function clampPt(value: number): number {
  return Math.min(MAX_PT, Math.max(MIN_PT, Math.round(value)));
}

/**
 * Writes one composite command so a click is one undo step across all text objects.
 * Reads the store fresh: a key handler can fire after a prior write in the same tick.
 * Objects already holding the value are skipped, so a no-op click adds no undo step.
 */
export function writeTextProps(label: string, ids: string[], values: (obj: SceneObject) => Record<string, unknown> | null): void {
  const s = useCanvasStore.getState();
  const cmds = ids.flatMap((id) => {
    const obj = s.doc.objects[id];
    if (!obj || obj.type !== 'text') return [];
    const next = values(obj);
    if (!next) return [];
    const changed = Object.keys(next).some((k) => obj.props[k] !== next[k]);
    if (!changed) return [];
    return [patchObjectCommand(id, { props: obj.props }, { props: { ...obj.props, ...next } }, label)];
  });
  if (cmds.length > 0) s.execute(compositeCommand(label, cmds));
}

function shownBodyValues(bodyFocused: boolean, bodyPt: number | null, format: BodyFormat) {
  return { shownPt: bodyFocused ? bodyPt : DEFAULT_PT, shownAlign: format.align ?? DEFAULT_ALIGN, shownColor: format.color };
}

// What the controls show: the selected text objects' values, else the page text at the caret.
function shownValues(texts: SceneObject[], bodyFocused: boolean, bodyPt: number | null, format: BodyFormat) {
  const first = texts[0];
  if (!first) return shownBodyValues(bodyFocused, bodyPt, format);
  // Null means mixed sizes: the box goes blank, as Word shows it.
  const sizes = new Set(texts.map((o) => Number(o.props.fontSize ?? DEFAULT_PT)));
  return {
    shownPt: sizes.size === 1 ? [...sizes][0] : null,
    shownAlign: (first.props.align as BodyAlign | undefined) ?? DEFAULT_ALIGN,
    shownColor: (first.props.color as string | undefined) ?? null,
  };
}

/** What the text tools act on: selected text objects first, else the page text at the caret. */
export function useTextFormatState() {
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const objects = useCanvasStore((s) => s.doc.objects);
  const textIds = useMemo(() => selectedIds.filter((id) => objects[id]?.type === 'text'), [selectedIds, objects]);
  const hasText = textIds.length > 0;
  const bodyFocused = useSyncExternalStore(subscribeBodyFocus, isBodyFocused);
  const bodyPt = useSyncExternalStore(subscribeBodyFocus, getBodyFontPt);
  // A string key so the snapshot compares by value and does not re-render forever.
  const formatKey = useSyncExternalStore(subscribeBodyFocus, getBodyFormatKey);
  const format: BodyFormat = useMemo(() => (formatKey ? (JSON.parse(formatKey) as BodyFormat) : EMPTY_FORMAT), [formatKey]);
  const shown = shownValues(textIds.map((id) => objects[id]).filter((o): o is SceneObject => !!o), bodyFocused, bodyPt, format);
  return { textIds, hasText, bodyFocused, canSize: hasText || bodyFocused, format, ...shown };
}

function finishPick(select: HTMLSelectElement): void {
  // A focused select would take the next keystrokes as type-ahead and change the choice again.
  select.blur();
  refocusActiveBody();
}

// A keyboard pick fires change on the key's keydown (Enter commits the native dropdown). Refocusing then hands that
// same key press to the page text, which splits the paragraph. So a keyboard pick keeps the select focused until its
// key comes up; a mouse pick sends no keydown and refocuses at once.
export function useSelectKeyboardPick() {
  const pick = useRef<{ key: string | null; deferred: boolean }>({ key: null, deferred: false });
  return {
    props: {
      onKeyDown: (e: ReactKeyboardEvent<HTMLSelectElement>) => {
        pick.current.key = e.key;
        if (e.key === 'Enter') e.stopPropagation();
      },
      onKeyUp: (e: ReactKeyboardEvent<HTMLSelectElement>) => {
        if (pick.current.key !== e.key) return;
        const deferred = pick.current.deferred;
        pick.current = { key: null, deferred: false };
        if (deferred) finishPick(e.currentTarget);
      },
      onBlur: () => {
        pick.current = { key: null, deferred: false };
      },
    },
    afterChange: (select: HTMLSelectElement) => {
      if (pick.current.key !== null) {
        pick.current.deferred = true;
        return;
      }
      finishPick(select);
    },
  };
}
