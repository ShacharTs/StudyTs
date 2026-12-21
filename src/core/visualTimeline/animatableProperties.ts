// The registry of everything a motion may animate. The player's timeline, the editor's evaluateFrame and the element
// writer all read this one table, so showing a new property is one new row here, not a change to the engine.
//
// Motion values are plain numbers, so a colour is three channel keys (fillR, fillG, fillB) with values 0 to 255.
export type ColourProperty = 'fill' | 'stroke' | 'color';

type PropertyWrite =
  // x, y, rotate and scale are combined into one transform on the element group.
  | { kind: 'transform' }
  // A CSS property on the element group. `always` writes the resting value even when nothing animates it.
  | { kind: 'style'; css: string; always: boolean; unit?: string }
  // One channel of a colour. fill and stroke paint the shape inside the group; color is set on the group (text colour).
  | { kind: 'colour'; css: ColourProperty; channel: 0 | 1 | 2 }
  // How far along its path a path motion is (0 to 1); the frame turns it into x and y, so nothing writes it directly.
  | { kind: 'path' }
  // Real size of a rect or ellipse, kept centred: the shape grows from its middle, not its corner.
  | { kind: 'size'; axis: 'x' | 'y' }
  // One length of a dash pattern (on or off), written together as stroke-dasharray.
  | { kind: 'dash'; part: 'on' | 'off' }
  // How far a path has moved into its morph target (0 to 1); the writer blends the path data with it.
  | { kind: 'morph' };

export interface AnimatableProperty {
  key: string;
  /** The value when no motion sets it; colours have none, so an untouched shape keeps its own paint. */
  defaultValue: number | undefined;
  write: PropertyWrite;
}

export const COLOUR_PROPERTIES: readonly ColourProperty[] = ['fill', 'stroke', 'color'];
const CHANNEL_SUFFIXES = ['R', 'G', 'B'] as const;

const colourRows = (css: ColourProperty): AnimatableProperty[] =>
  CHANNEL_SUFFIXES.map((suffix, channel) => ({ key: `${css}${suffix}`, defaultValue: undefined, write: { kind: 'colour', css, channel: channel as 0 | 1 | 2 } }));

export const ANIMATABLE_PROPERTIES: readonly AnimatableProperty[] = [
  { key: 'x', defaultValue: 0, write: { kind: 'transform' } },
  { key: 'y', defaultValue: 0, write: { kind: 'transform' } },
  { key: 'scale', defaultValue: 1, write: { kind: 'transform' } },
  // Stretch on one axis only, multiplied with scale: how a shape grows wider or taller without new geometry.
  { key: 'scaleX', defaultValue: 1, write: { kind: 'transform' } },
  { key: 'scaleY', defaultValue: 1, write: { kind: 'transform' } },
  // Text size in pixels, on the element group (words inherit it).
  { key: 'fontSize', defaultValue: undefined, write: { kind: 'style', css: 'fontSize', always: false, unit: 'px' } },
  { key: 'rotate', defaultValue: 0, write: { kind: 'transform' } },
  { key: 'opacity', defaultValue: 1, write: { kind: 'style', css: 'opacity', always: true } },
  { key: 'strokeDashoffset', defaultValue: 0, write: { kind: 'style', css: 'strokeDashoffset', always: false } },
  { key: 'strokeWidth', defaultValue: undefined, write: { kind: 'style', css: 'strokeWidth', always: false } },
  { key: 'fillOpacity', defaultValue: undefined, write: { kind: 'style', css: 'fillOpacity', always: false } },
  ...COLOUR_PROPERTIES.flatMap(colourRows),
  { key: 'travel', defaultValue: undefined, write: { kind: 'path' } },
  { key: 'width', defaultValue: undefined, write: { kind: 'size', axis: 'x' } },
  { key: 'height', defaultValue: undefined, write: { kind: 'size', axis: 'y' } },
  { key: 'dashOn', defaultValue: undefined, write: { kind: 'dash', part: 'on' } },
  { key: 'dashOff', defaultValue: undefined, write: { kind: 'dash', part: 'off' } },
  { key: 'morph', defaultValue: undefined, write: { kind: 'morph' } },
];

export const ANIMATABLE_KEYS: readonly string[] = ANIMATABLE_PROPERTIES.map((property) => property.key);

const BY_KEY = new Map(ANIMATABLE_PROPERTIES.map((property) => [property.key, property]));

export const isAnimatableKey = (key: string): boolean => BY_KEY.has(key);
export const defaultValueOf = (key: string): number | undefined => BY_KEY.get(key)?.defaultValue;

// A colour needs all three channels to mean anything; this names the ones that have only some.
export function incompleteColours(keys: Iterable<string>): ColourProperty[] {
  const present = new Set(keys);
  return COLOUR_PROPERTIES.filter((css) => {
    const count = CHANNEL_SUFFIXES.filter((suffix) => present.has(`${css}${suffix}`)).length;
    return count > 0 && count < CHANNEL_SUFFIXES.length;
  });
}
