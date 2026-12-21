import { DOCUMENT_TEXT_COLOURS } from '@core/theme/documentColours';
import { HIGHLIGHT_NAMES, type HighlightName } from '../page/body/bodyFormat';

// value is a hex for text colours and a highlight token name (see HIGHLIGHT_NAMES) for highlights.
export interface PaletteColour {
  value: string;
  name: string;
}

// The text colour swatches; their hex values are stored in documents, so they live with the theme's fixed colours.
export const STANDARD_COLOURS: PaletteColour[] = DOCUMENT_TEXT_COLOURS.map(({ value, name }) => ({ value, name }));

// Same names as the --highlight-* tokens, so a swatch and the page highlight can never disagree in either theme.
export const HIGHLIGHT_COLOURS: PaletteColour[] = HIGHLIGHT_NAMES.map((token: HighlightName) => ({
  value: token,
  name: token.charAt(0).toUpperCase() + token.slice(1),
}));
