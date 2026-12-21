import { Extension } from '@tiptap/core';
import { BackgroundColor, Color, FontFamily, TextStyle } from '@tiptap/extension-text-style';
import { STORED_BLACK } from '@core/theme/documentColours';
import { highlightNameFor } from './bodyFormat';

// The TipTap extensions of the page body. Kept apart from the ribbon commands (bodyFormat, bodyFontSize), so the
// ribbon does not pull TipTap into the editor's first chunk: only the lazy PageBody imports this file.

// Font size on the page text as a textStyle attribute, so it survives save, reload and copy.
const BodyFontSize = Extension.create({
  name: 'bodyFontSize',
  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize || null,
            renderHTML: (attributes) => (attributes.fontSize ? { style: `font-size: ${attributes.fontSize}` } : {}),
          },
        },
      },
    ];
  },
});

export const BODY_TEXT_EXTENSIONS = [TextStyle, BodyFontSize];

// Paragraph alignment on page text as a block attribute. The TextAlign package is not installed, and
// the body only needs left, centre and right, so one global attribute is enough.
const BodyTextAlign = Extension.create({
  name: 'bodyTextAlign',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (element) => element.style.textAlign || null,
            renderHTML: (attributes) => (attributes.textAlign ? { style: `text-align: ${attributes.textAlign}` } : {}),
          },
        },
      },
    ];
  },
});

// Black text is invisible on the dark paper, so a black mark renders in the theme ink. The stored value stays #000000,
// so the same document reads correctly in both themes and the palette still reports Black as picked.
const BodyColor = Color.extend({
  addGlobalAttributes() {
    return [{
      types: ['textStyle'],
      attributes: {
        color: {
          default: null,
          parseHTML: (element: HTMLElement) => element.style.color.replace(/['"]+/g, '') || null,
          renderHTML: (attributes: { color?: string | null }) => {
            if (!attributes.color) return {};
            const ink = attributes.color.toLowerCase() === STORED_BLACK ? 'var(--color-ink)' : attributes.color;
            return { style: `color: ${ink}` };
          },
        },
      },
    }];
  },
});

const BodyHighlight = BackgroundColor.extend({
  addGlobalAttributes() {
    return [{
      types: ['textStyle'],
      attributes: {
        backgroundColor: {
          default: null,
          parseHTML: (element: HTMLElement) => highlightNameFor(element.style.backgroundColor.replace(/['"]+/g, '')),
          renderHTML: (attributes: { backgroundColor?: string | null }) => {
            const name = highlightNameFor(attributes.backgroundColor);
            if (!name) return {};
            return { style: `background-color: var(--highlight-${name})` };
          },
        },
      },
    }];
  },
});

/** Colour, highlight and font family ride on the textStyle mark that BODY_TEXT_EXTENSIONS already registers. */
export const BODY_FORMAT_EXTENSIONS = [BodyColor, BodyHighlight, FontFamily, BodyTextAlign];
