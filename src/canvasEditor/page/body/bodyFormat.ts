import { LEGACY_HIGHLIGHT_HEX } from '@core/theme/documentColours';
import type { Editor } from '@tiptap/react';
import { getActiveBodyPageId, getPageBodyEditor, notifyBodyChanged } from './pageBodyEditors';

// Text formatting for the page body, shared by the Home ribbon. Every command returns false when no
// page text is active, so a ribbon click with nothing to format is a visible no-op, not a silent write.

// Fonts the page body offers. Written as CSS font-family names; no font files are loaded for them.
export const BODY_FONT_FAMILIES = ['Arial', 'Times New Roman', 'Georgia', 'Courier New', 'Verdana'];

export type BodyAlign = 'left' | 'center' | 'right';
export type BodyBlock = 'normal' | 'h1' | 'h2' | 'quote';
export type BodyMark = 'bold' | 'italic' | 'underline' | 'strike';

// The mark stores a token name, and the page CSS draws var(--highlight-<name>) so the tint follows the theme.
export const HIGHLIGHT_NAMES = ['yellow', 'orange', 'green', 'blue', 'purple', 'pink', 'grey', 'red', 'brown', 'neutral'] as const;
export type HighlightName = (typeof HIGHLIGHT_NAMES)[number];

// Hex highlights saved before token names existed (see documentColours).
const LEGACY_HIGHLIGHTS = LEGACY_HIGHLIGHT_HEX as ReadonlyArray<{ hex: string; name: HighlightName }>;
const HEX = /^#[0-9a-f]{6}$/i;
const TOKEN_REF = /^var\(--highlight-([a-z]+)\)$/;

function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function nearestName(hex: string): HighlightName {
  const [r, g, b] = channels(hex);
  let best = LEGACY_HIGHLIGHTS[0];
  let bestDistance = Infinity;
  for (const entry of LEGACY_HIGHLIGHTS) {
    const [lr, lg, lb] = channels(entry.hex);
    const d = (lr - r) ** 2 + (lg - g) ** 2 + (lb - b) ** 2;
    if (d < bestDistance) {
      best = entry;
      bestDistance = d;
    }
  }
  return best.name;
}

/** Reads a stored highlight (token name, var() reference from the DOM, or a legacy hex) as a token name. Null means no usable highlight. */
export function highlightNameFor(value: string | null | undefined): HighlightName | null {
  if (!value) return null;
  const trimmed = value.trim();
  if ((HIGHLIGHT_NAMES as readonly string[]).includes(trimmed)) return trimmed as HighlightName;
  const ref = TOKEN_REF.exec(trimmed);
  if (ref && (HIGHLIGHT_NAMES as readonly string[]).includes(ref[1])) return ref[1] as HighlightName;
  if (HEX.test(trimmed)) return nearestName(trimmed);
  return null;
}

function activeEditor(): Editor | undefined {
  const id = getActiveBodyPageId();
  const editor = id ? getPageBodyEditor(id) : undefined;
  return editor && editor.isEditable ? editor : undefined;
}

// Runs one command, then tells the ribbon so its pressed states refresh. A caret-only change fires no selection update, so this call is needed.
function run(command: (editor: Editor) => boolean): boolean {
  const editor = activeEditor();
  if (!editor) return false;
  const ok = command(editor);
  notifyBodyChanged();
  return ok;
}

export function toggleBodyMark(mark: BodyMark): boolean {
  return run((e) => e.chain().toggleMark(mark).run());
}

export function setBodyColor(hex: string): boolean {
  return run((e) => e.chain().setColor(hex).run());
}

/** Drops the text colour mark so the text takes the default colour again. */
export function clearBodyColor(): boolean {
  return run((e) => e.chain().unsetColor().run());
}

export function setBodyFontFamily(family: string | null): boolean {
  return run((e) => (family ? e.chain().setFontFamily(family).run() : e.chain().unsetFontFamily().run()));
}

export function setBodyHighlight(name: HighlightName): boolean {
  return run((e) => e.chain().setBackgroundColor(name).run());
}

export function clearBodyHighlight(): boolean {
  return run((e) => e.chain().unsetBackgroundColor().run());
}

/** Sets the alignment of the paragraph or heading at the caret, or of every one in the selection. */
export function setBodyTextAlign(align: BodyAlign): boolean {
  // Written by hand: updateAttributes takes one node type, and a chain reports false when the other type is absent.
  return run((e) => {
    const { tr, doc, selection } = e.state;
    let found = false;
    doc.nodesBetween(selection.from, selection.to, (node, pos) => {
      if (node.type.name !== 'paragraph' && node.type.name !== 'heading') return;
      found = true;
      if (node.attrs.textAlign !== align) tr.setNodeMarkup(pos, undefined, { ...node.attrs, textAlign: align });
    });
    if (tr.docChanged) e.view.dispatch(tr);
    return found;
  });
}

export function setBodyBlock(block: BodyBlock): boolean {
  return run((e) => {
    if (block === 'quote') return e.chain().toggleBlockquote().run();
    return block === 'normal' ? e.chain().setParagraph().run() : e.chain().setHeading({ level: block === 'h1' ? 1 : 2 }).run();
  });
}

/** Removes every mark (bold, colour, font, highlight) from the selection and keeps the text. */
export function clearBodyFormatting(): boolean {
  return run((e) => e.chain().unsetAllMarks().run());
}

export function toggleBodyList(kind: 'bullet' | 'ordered'): boolean {
  return run((e) => (kind === 'bullet' ? e.chain().toggleBulletList().run() : e.chain().toggleOrderedList().run()));
}

/**
 * The formatting at the caret as one string, so useSyncExternalStore can compare it by value.
 * An object would be new on every read and re-render forever.
 */
export function getBodyFormatKey(): string {
  const editor = activeEditor();
  if (!editor) return '';
  const style = editor.getAttributes('textStyle');
  const block = editor.isActive('heading', { level: 1 })
    ? 'h1'
    : editor.isActive('heading', { level: 2 })
      ? 'h2'
      : editor.isActive('blockquote')
        ? 'quote'
        : 'normal';
  return JSON.stringify({
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    underline: editor.isActive('underline'),
    strike: editor.isActive('strike'),
    family: (style.fontFamily as string | undefined) ?? null,
    color: (style.color as string | undefined) ?? null,
    highlight: highlightNameFor(style.backgroundColor as string | undefined),
    block,
    align: (editor.getAttributes('heading').textAlign as string | undefined) ?? (editor.getAttributes('paragraph').textAlign as string | undefined) ?? null,
    bullet: editor.isActive('bulletList'),
    ordered: editor.isActive('orderedList'),
  });
}
