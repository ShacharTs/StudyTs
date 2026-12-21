// Colours stored inside documents. They are data, not UI chrome: a theme token would change what a saved document says.

// Stored values only. The swatches draw them on the page paper (see canvasEditor ColourPaletteButton), so black and white read on both themes.
// Hex is the persisted document value, not UI chrome, so it cannot be a theme token.
export const DOCUMENT_TEXT_COLOURS: ReadonlyArray<{ value: string; name: string }> = [
  { value: '#000000', name: 'Black' },
  { value: '#ffffff', name: 'White' },
  { value: '#e5484d', name: 'Red' },
  { value: '#f76b15', name: 'Orange' },
  { value: '#f5d90a', name: 'Yellow' },
  { value: '#30a46c', name: 'Green' },
  { value: '#0091ff', name: 'Blue' },
  { value: '#8e4ec6', name: 'Purple' },
  { value: '#6e6e6e', name: 'Grey' },
  { value: '#d6409f', name: 'Pink' },
];

// Black from the colour picker. Black text is invisible on the dark paper, so the page draws it in the theme ink.
export const STORED_BLACK = '#000000';

// Hex highlights saved before token names existed. Each maps to the nearest --highlight-* name, so old documents keep their colour family.
export const LEGACY_HIGHLIGHT_HEX: ReadonlyArray<{ hex: string; name: string }> = [
  { hex: '#fff3a3', name: 'yellow' },
  { hex: '#fdf1a6', name: 'yellow' },
  { hex: '#ffe0c2', name: 'orange' },
  { hex: '#d3f5df', name: 'green' },
  { hex: '#d6ecff', name: 'blue' },
  { hex: '#e9dcff', name: 'purple' },
  { hex: '#ffd6e8', name: 'pink' },
  { hex: '#e5e5e5', name: 'grey' },
  { hex: '#fbeeee', name: 'red' },
  { hex: '#f2f2f2', name: 'neutral' },
];

// The stage swatches as numbers, for a colour change in a lesson: the engine animates numbers and a theme variable has
// none of its own. Stored in the lesson as motion values, so they are data like the colours above (dark-theme values).
export const STAGE_THEME_HEX: Readonly<Record<string, string>> = {
  '--viz-blue': '#4f8cff', '--viz-purple': '#a06bf0', '--viz-cyan': '#22b8cf', '--viz-orange': '#f08c3a', '--viz-yellow': '#e5c13a',
  '--viz-pink': '#e86aa8', '--accent-green': '#10b981', '--accent-danger': '#e57468', '--accent': '#c98a3a',
};
