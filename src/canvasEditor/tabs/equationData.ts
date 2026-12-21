import { MATH_GROUPS } from './mathSymbols';

// Equation tab data. Snippets reuse MATH_GROUPS where it already has one, so
// the LaTeX matches the rest of the editor. Only the entries the spec needs
// and MATH_GROUPS lacks live in this file.

const MATH_ITEMS = MATH_GROUPS.flatMap((g) => g.items);

// Symbols the spec shows that MATH_GROUPS does not have, keyed by the glyph shown.
const EXTRA_SYMBOL_LATEX: Record<string, string> = {
  '=': '=',
  '!': '!',
  '<': '<',
  '>': '>',
  '~': '\\sim ',
  '%': '\\% ',
  '°': '^{\\circ} ',
  '°F': '^{\\circ}\\mathrm{F} ',
  '°C': '^{\\circ}\\mathrm{C} ',
  '∝': '\\propto ',
  '≪': '\\ll ',
  '≫': '\\gg ',
  '≅': '\\cong ',
  '∛': '\\sqrt[3]{$0} ',
  '∜': '\\sqrt[4]{$0} ',
  '∪': '\\cup ',
  '∩': '\\cap ',
  '∅': '\\emptyset ',
  '∄': '\\nexists ',
  '∋': '\\ni ',
  '↑': '\\uparrow ',
};

// Looks the glyph up in MATH_GROUPS first, then in the extra table. A glyph in
// neither place is a typo, so it throws instead of inserting nothing.
function symbolLatex(glyph: string): string {
  const snippet = MATH_ITEMS.find((i) => i.l === glyph)?.s ?? EXTRA_SYMBOL_LATEX[glyph];
  if (!snippet) throw new Error(`No LaTeX mapping for equation symbol "${glyph}"`);
  return snippet;
}

export interface StructureEntry {
  /** Drives the icon choice, the i18n key under canvasBlocks.ribbon.equation.structures, and the gallery. */
  id: string;
  /** What the main button inserts. Every other option is in the chevron gallery. */
  snippet: string;
}

// Looks a snippet up by its MATH_GROUPS tooltip. A missing tooltip throws so a rename fails loudly.
function fromMathTooltip(tooltip: string): string {
  const item = MATH_ITEMS.find((i) => i.t === tooltip);
  if (!item) throw new Error(`No MATH_GROUPS snippet with tooltip "${tooltip}"`);
  return item.s;
}

export const STRUCTURE_GROUPS: readonly StructureEntry[] = [
  { id: 'fraction', snippet: fromMathTooltip('Fraction') },
  { id: 'script', snippet: fromMathTooltip('Superscript') },
  { id: 'radical', snippet: fromMathTooltip('Square root') },
  { id: 'integral', snippet: fromMathTooltip('Integral') },
  { id: 'largeOperator', snippet: fromMathTooltip('Summation') },
  { id: 'bracket', snippet: fromMathTooltip('Auto brackets') },
  { id: 'function', snippet: '\\sin ' },
  { id: 'accent', snippet: fromMathTooltip('Vector') },
  { id: 'limitLog', snippet: fromMathTooltip('Limit') },
  { id: 'operator', snippet: symbolLatex('×') },
  { id: 'matrix', snippet: fromMathTooltip('Matrix') },
];
