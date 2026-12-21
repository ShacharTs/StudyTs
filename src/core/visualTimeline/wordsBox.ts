import type { ClipVisualElementSpec as VisualElementSpec } from '../types/visualSpec';

// A plain label (Plain text, Heading) is as big as its words. Typeset words are drawn centred in their box, so a box far
// wider than the words only shows as a huge frame around a few letters.
const REM_PX = 16;
const DEFAULT_LABEL_REM = 1.15;
// Average glyph width as a fraction of the font size, wide enough for the heavy heading weight.
const GLYPH_EM = 0.62;
const LINE_EM = 1.45;
// Room for the label's backing pill, which pads the words by a few pixels on each side.
const PAD_X = 22;
const PAD_Y = 10;
const MIN_WIDTH = 40;

const fontPx = (element: VisualElementSpec): number => {
  const rem = Number.parseFloat(String(element.style?.['--label-size'] ?? ''));
  return (Number.isFinite(rem) ? rem : DEFAULT_LABEL_REM) * REM_PX;
};

const isPlainLabel = (element: VisualElementSpec): boolean => element.kind === 'math' && !element.builder?.parent && !element.builder?.link;

/** How wide a label's words draw, pill included, in stage units. */
export function wordsWidth(element: VisualElementSpec): number {
  const lines = (element.content ?? '').split('\n');
  return Math.max(MIN_WIDTH, Math.ceil(Math.max(...lines.map((line) => line.length), 1) * fontPx(element) * GLYPH_EM) + PAD_X);
}

/** Resizes a plain label's box to its words, keeping its centre where it was. Anything else comes back untouched. */
export function fitWordsBox(element: VisualElementSpec): VisualElementSpec {
  if (!isPlainLabel(element)) return element;
  const lines = (element.content ?? '').split('\n');
  const px = fontPx(element);
  const width = wordsWidth(element);
  const height = Math.ceil(lines.length * px * LINE_EM) + PAD_Y;
  const { x, y, width: oldW, height: oldH } = element.attrs;
  const centreX = Number(x) + Number(oldW) / 2;
  const centreY = Number(y) + Number(oldH) / 2;
  return { ...element, attrs: { ...element.attrs, x: centreX - width / 2, y: centreY - height / 2, width, height } };
}
