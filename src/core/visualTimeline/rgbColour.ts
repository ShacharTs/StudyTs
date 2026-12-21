export interface Rgb {
  r: number;
  g: number;
  b: number;
}

const clamp = (value: number): number => Math.min(255, Math.max(0, Math.round(Number.isFinite(value) ? value : 0)));
const pair = (value: number): string => clamp(value).toString(16).padStart(2, '0');

export const rgbToHex = ({ r, g, b }: Rgb): string => `#${pair(r)}${pair(g)}${pair(b)}`;

// Only a full #rrggbb is read; a theme variable or a short form returns null, so the caller keeps its own default.
export function hexToRgb(text: unknown): Rgb | null {
  const match = typeof text === 'string' ? /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text.trim()) : null;
  return match ? { r: parseInt(match[1], 16), g: parseInt(match[2], 16), b: parseInt(match[3], 16) } : null;
}

// A swatch stores a theme variable, which has no hex of its own. The lookup reads the variable's current value, so the number
// fields show the colour the object actually wears rather than a fixed fallback.
export function resolveRgb(text: unknown, lookup: (name: string) => string): Rgb | null {
  const variable = typeof text === 'string' ? /^var\((--[\w-]+)\)$/.exec(text.trim()) : null;
  return variable ? hexToRgb(lookup(variable[1]).trim()) : hexToRgb(text);
}
