import type { ClipVisualElementSpec as VisualElementSpec, VisualMotionSpec, ClipVisualSpec as VisualSpec } from '../types/visualSpec';
import { OBJECT_KINDS as KINDS, type EffectTone, type ObjectKind } from '../visualBuilder/objectKinds';
import { listPacks, packObjectByRef } from '../visualBuilder/diagramPacks/stylePackRegistry';
import { freshId, MIN_CLIP_SECONDS } from './clipEdits';
import { MOTION_PRESETS } from './motionPresets';
import { fitWindow } from './effectWindow';
import { fromFrames, toFrames } from './timingMath';
import { overlayElement, type OverlayKind } from './effectOverlays';
import { overlaysOf } from './elementGroups';
import { TRAVEL_KEY } from './motionPath';
import { hexToRgb } from './rgbColour';
import { STAGE_THEME_HEX } from '../theme/documentColours';

export { effectGroups, setEffectWindow, type EffectGroup } from './effectWindow';

// The builder's effects, as the animation menu always listed them, now played by the clip engine. An effect is a recipe of
// one or more motion steps over the engine's animatable properties; applying it adds those motions to the object.
export { OBJECT_KINDS, type ObjectKind } from '../visualBuilder/objectKinds';

interface EffectStep {
  from: Record<string, number>;
  to: Record<string, number>;
  easing: string;
  /** Where the step starts and how much of the effect's length it takes, as fractions of the whole. */
  at: number;
  span: number;
  /** The step rides the owner's arrow (travel 0 to 1), for a token on a connection. */
  ridesOwner?: boolean;
}

export interface EffectDef {
  id: string;
  label: string;
  description: string;
  icon: string;
  tone: EffectTone;
  kinds: readonly ObjectKind[];
  durationSec: number;
  steps: readonly EffectStep[];
  /** Attributes and style the object needs before the steps can play (dashes for a line that draws or flows). */
  prepare?: { attrs?: Record<string, number | string>; style?: Record<string, number | string> };
  /** 'core' or the id of the pack that declares the effect. */
  source: string;
  /** Drawn on top of the object (a flow, a trace, a token); the steps then play on that drawing, not on the object. */
  overlay?: OverlayKind;
  /** Steps that depend on the object itself, such as a colour change that starts from the object's own colour. */
  stepsOf?: (element: VisualElementSpec) => EffectStep[];
}

const CORE = 'core';
const ALL = KINDS;
const whole = (from: Record<string, number>, to: Record<string, number>, easing: string): EffectStep[] => [{ from, to, easing, at: 0, span: 1 }];
// An effect must be readable and easy to edit, not a flash: one step lasts at least 0.8 s, and each step of a longer effect at
// least 0.6 s (a pulse or a bounce goes there and back, so it takes 1.2 s). Anything shorter is lengthened to this baseline.
const ONE_STEP_SECONDS = 0.8;
const EACH_STEP_SECONDS = 0.6;
const readable = (seconds: number, stepCount: number): number => Math.max(seconds, stepCount > 1 ? stepCount * EACH_STEP_SECONDS : ONE_STEP_SECONDS);
// Swells and settles, hops and lands: two steps that end where they began.
const there = (from: Record<string, number>, to: Record<string, number>, easing: string): EffectStep => ({ from, to, easing, at: 0, span: 0.5 });
const back = (from: Record<string, number>, to: Record<string, number>, easing: string): EffectStep => ({ from, to, easing, at: 0.5, span: 0.5 });

// A whole effect drawn on an overlay: it shows, plays its change over the whole length, and hides again at the end.
function overlayRun(from: Record<string, number>, to: Record<string, number>, easing: string): EffectStep[] {
  return [
    { from: { opacity: 0 }, to: { opacity: 1 }, easing: 'linear', at: 0, span: 0.08 },
    { from, to, easing, at: 0, span: 1 },
    { from: { opacity: 1 }, to: { opacity: 0 }, easing: 'linear', at: 0.92, span: 0.08 },
  ];
}

// One property through a list of values, an even share of the effect each (a shake, a heartbeat).
function keyframes(key: string, values: number[], easing: string): EffectStep[] {
  const count = values.length - 1;
  return values.slice(1).map((value, index) => ({ from: { [key]: values[index] }, to: { [key]: value }, easing, at: index / count, span: 1 / count }));
}

const THEME_HEX = STAGE_THEME_HEX;
const DEFAULT_HEX = THEME_HEX['--viz-blue'];

function colourOf(value: unknown): { r: number; g: number; b: number } {
  const variable = typeof value === 'string' ? /^var\((--[\w-]+)\)$/.exec(value.trim()) : null;
  return hexToRgb(variable ? THEME_HEX[variable[1]] : value) ?? (hexToRgb(DEFAULT_HEX) as { r: number; g: number; b: number });
}

const channels = (prefix: string, rgb: { r: number; g: number; b: number }): Record<string, number> => ({ [`${prefix}R`]: rgb.r, [`${prefix}G`]: rgb.g, [`${prefix}B`]: rgb.b });

// A line has only an outline; a closed path (a diamond, a pack shape) is filled like any other shape, so its fill changes too.
const hasFill = (element: VisualElementSpec): boolean => element.style?.fill !== undefined && element.style.fill !== 'none';
const paintsOf = (element: VisualElementSpec): string[] => {
  if (element.kind === 'text') return ['fill'];
  return element.kind === 'path' && !hasFill(element) ? ['stroke'] : ['stroke', 'fill'];
};

// The colour an object wears as drawn, as #rrggbb (a theme swatch read as its stage value).
export function ownColour(element: VisualElementSpec): string {
  const { r, g, b } = colourOf(element.style?.[paintsOf(element)[0]] ?? element.attrs[paintsOf(element)[0]]);
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

// A shape's glow (its drop shadow) is drawn in currentColor, under a see-through fill. A tint that left it alone showed the
// old colour through the new one (orange over green read as olive), so a shape's own colour changes with its paint.
const tintedPaints = (element: VisualElementSpec): string[] => (element.kind === 'text' || element.kind === 'math' || element.kind === 'bubble' ? paintsOf(element) : [...paintsOf(element), 'color']);

// The motion values of a colour change between two #rrggbb colours, on the paints the object has.
export function tintValues(element: VisualElementSpec, fromHex: string, toHex: string): { from: Record<string, number>; to: Record<string, number> } {
  const from = colourOf(fromHex);
  const to = colourOf(toHex);
  return {
    from: Object.assign({}, ...tintedPaints(element).map((paint) => channels(paint, from))),
    to: Object.assign({}, ...tintedPaints(element).map((paint) => channels(paint, to))),
  };
}

// A colour change from what the object wears now to a new colour: outline and fill for a shape, the stroke of a line.
function tintSteps(element: VisualElementSpec, hex: string): EffectStep[] {
  const values = tintValues(element, ownColour(element), hex);
  return whole(values.from, values.to, 'outQuad');
}

// A shape that wears the default colour, for the steps a colour change lists before it knows its object.
const PLAIN_SHAPE: VisualElementSpec = { id: 'plain', kind: 'circle', attrs: {}, timing: { startTime: 0, duration: 1 } };

// The colour a colour-change effect turns its object to, or null for any other effect.
export const tintHexOf = (effectId: string): string | null => TINTS.find(([id]) => id === effectId)?.[2] ?? null;

// The step colours of a walkthrough (visited, current, done, rejected), each one an effect of its own.
const TINTS: Array<[string, string, string, string]> = [
  ['tint-orange', 'Turn orange', THEME_HEX['--viz-orange'], 'The object turns orange: the one being worked on now.'],
  ['tint-purple', 'Turn purple', THEME_HEX['--viz-purple'], 'The object turns purple: seen, waiting its turn.'],
  ['tint-green', 'Turn green', THEME_HEX['--accent-green'], 'The object turns green: done or accepted.'],
  ['tint-red', 'Turn red', THEME_HEX['--accent-danger'], 'The object turns red: rejected or wrong.'],
  ['tint-blue', 'Turn blue', THEME_HEX['--viz-blue'], 'The object turns back to blue.'],
];

// Effects the builder offered that need more than a property over time (a token riding an arrow, a light bar, a note beside
// a shape, letters appearing, a colour change from a theme token) are not here until the engine can play them.
const CORE_DRAFTS: EffectDef[] = [
  { id: 'fill', label: 'Fill', description: 'The shape fills with colour.', icon: '◐', tone: 'fill', kinds: ['closed', 'box'], durationSec: 0.9, steps: whole({ fillOpacity: 0.05 }, { fillOpacity: 0.7 }, 'outCubic'), source: CORE },
  { id: 'reveal', label: 'Reveal', description: 'The shape fades in.', icon: '◌', tone: 'look', kinds: ALL, durationSec: 0.5, steps: whole({ opacity: 0 }, { opacity: 1 }, 'outQuad'), source: CORE },
  { id: 'remove', label: 'Remove', description: 'The shape fades out and stays gone.', icon: '◍', tone: 'look', kinds: ALL, durationSec: 0.5, steps: whole({ opacity: 1 }, { opacity: 0 }, 'outQuad'), source: CORE },
  { id: 'draw', label: 'Draw in', description: 'The arrow draws from start to end.', icon: '╱', tone: 'fill', kinds: ['arrow', 'path'], durationSec: 0.7, steps: whole({ strokeDashoffset: 1 }, { strokeDashoffset: 0 }, 'outCubic'), prepare: { attrs: { pathLength: 1 }, style: { strokeDasharray: 1 } }, source: CORE },
  { id: 'flow', label: 'Flow', description: 'Dashes stream along the arrow from one node to the next, while the arrow stays as drawn.', icon: '⇢', tone: 'flow', kinds: ['arrow', 'path'], durationSec: 2.4, steps: overlayRun({ strokeDashoffset: 0 }, { strokeDashoffset: -90 }, 'linear'), overlay: 'flow', source: CORE },
  { id: 'spark', label: 'Zigzag', description: 'A zigzag spark runs along the arrow.', icon: 'ϟ', tone: 'zig', kinds: ['arrow', 'path'], durationSec: 1.6, steps: overlayRun({ strokeDashoffset: 0 }, { strokeDashoffset: -60 }, 'linear'), overlay: 'spark', source: CORE },
  { id: 'trace', label: 'Trace', description: 'The arrow lights up from its start node to its end node and stays lit, like a path walked.', icon: '➝', tone: 'flow', kinds: ['arrow', 'path'], durationSec: 1.4, steps: [{ from: { opacity: 0 }, to: { opacity: 1 }, easing: 'linear', at: 0, span: 0.08 }, { from: { strokeDashoffset: 1 }, to: { strokeDashoffset: 0 }, easing: 'inOutQuad', at: 0, span: 1 }], overlay: 'trace', source: CORE },
  { id: 'travel', label: 'Travel', description: 'A token rides the arrow from its start node to its end node.', icon: '●', tone: 'flow', kinds: ['arrow', 'path'], durationSec: 1.6, steps: [{ from: { opacity: 0 }, to: { opacity: 1 }, easing: 'linear', at: 0, span: 0.1 }, { from: { [TRAVEL_KEY]: 0 }, to: { [TRAVEL_KEY]: 1 }, easing: 'inOutQuad', at: 0, span: 1, ridesOwner: true }, { from: { opacity: 1 }, to: { opacity: 0 }, easing: 'linear', at: 0.9, span: 0.1 }], overlay: 'travel', source: CORE },
  { id: 'frame', label: 'Zigzag outline', description: 'A marching dashed frame, like the swap marker.', icon: '▨', tone: 'zig', kinds: ['box'], durationSec: 0.6, steps: whole({ strokeDashoffset: 0 }, { strokeDashoffset: -26 }, 'linear'), prepare: { style: { strokeDasharray: '8 5' } }, source: CORE },
  { id: 'pulse', label: 'Pulse', description: 'The shape swells and settles.', icon: '◎', tone: 'look', kinds: ['closed', 'box', 'text'], durationSec: 0.6, steps: [there({ scale: 1 }, { scale: 1.18 }, 'outQuad'), back({ scale: 1.18 }, { scale: 1 }, 'inOutQuad')], source: CORE },
  { id: 'glow', label: 'Glow', description: 'Glows until the step ends or you calm it down.', icon: '✺', tone: 'look', kinds: ALL, durationSec: 0.8, steps: [there({ strokeWidth: 3 }, { strokeWidth: 9 }, 'outQuad'), back({ strokeWidth: 9 }, { strokeWidth: 3 }, 'inOutQuad')], source: CORE },
  { id: 'fade', label: 'Fade', description: 'The object dims to make the rest stand out.', icon: '◔', tone: 'look', kinds: ALL, durationSec: 0.5, steps: whole({ opacity: 1 }, { opacity: 0.3 }, 'outQuad'), source: CORE },
  { id: 'outline', label: 'Emphasise outline', description: 'The outline thickens.', icon: '▢', tone: 'look', kinds: ['arrow', 'closed', 'box', 'path'], durationSec: 0.4, steps: whole({ strokeWidth: 3 }, { strokeWidth: 7 }, 'outQuad'), source: CORE },
  { id: 'soften', label: 'Soft highlight', description: 'The fill brightens softly.', icon: '◖', tone: 'look', kinds: ['closed', 'box'], durationSec: 0.5, steps: whole({ fillOpacity: 0.25 }, { fillOpacity: 0.6 }, 'outQuad'), source: CORE },
  { id: 'move', label: 'Move', description: 'The object slides to a new spot.', icon: '➜', tone: 'look', kinds: ['closed', 'box', 'text'], durationSec: 0.9, steps: whole({ y: 0 }, { y: 120 }, 'outCubic'), source: CORE },
  { id: 'grow', label: 'Grow or shrink', description: 'The object grows to a larger size.', icon: '⤢', tone: 'look', kinds: ['closed', 'box'], durationSec: 0.5, steps: whole({ scale: 1 }, { scale: 1.35 }, 'outBack'), source: CORE },
  { id: 'bounce', label: 'Bounce', description: 'The object hops up and settles back.', icon: '⤒', tone: 'look', kinds: ['closed', 'box', 'text'], durationSec: 0.6, steps: [there({ y: 0 }, { y: -28 }, 'outQuad'), back({ y: -28 }, { y: 0 }, 'inQuad')], source: CORE },
  // Back from the builder before the redesign: emphasis that stays until something calms it.
  { id: 'highlight', label: 'Highlight', description: 'The object grows a little and its outline thickens, and stays so.', icon: '✦', tone: 'look', kinds: ['closed', 'box', 'text'], durationSec: 0.8, steps: whole({ scale: 1, strokeWidth: 3 }, { scale: 1.12, strokeWidth: 6 }, 'outBack'), source: CORE },
  { id: 'calm', label: 'Calm down', description: 'Back to normal after a highlight, a fade or a glow.', icon: '○', tone: 'look', kinds: ALL, durationSec: 0.6, steps: whole({ scale: 1.12, opacity: 0.3, strokeWidth: 6 }, { scale: 1, opacity: 1, strokeWidth: 3 }, 'outQuad'), source: CORE },
  // More motion in the spirit of the Anime.js examples, all made of the properties the engine already plays.
  { id: 'popIn', label: 'Pop in', description: 'Appears from nothing with a small overshoot.', icon: '✸', tone: 'look', kinds: ALL, durationSec: 0.8, steps: whole({ scale: 0, opacity: 0 }, { scale: 1, opacity: 1 }, 'outBack'), source: CORE },
  { id: 'dropIn', label: 'Drop in', description: 'Falls in from above and bounces to rest.', icon: '⤓', tone: 'look', kinds: ['closed', 'box', 'text'], durationSec: 1.2, steps: whole({ y: -80, opacity: 0 }, { y: 0, opacity: 1 }, 'outBounce'), source: CORE },
  { id: 'zoomOut', label: 'Zoom out', description: 'Shrinks away and is gone.', icon: '⊙', tone: 'look', kinds: ALL, durationSec: 0.8, steps: whole({ scale: 1, opacity: 1 }, { scale: 0.2, opacity: 0 }, 'inCubic'), source: CORE },
  { id: 'shake', label: 'Shake', description: 'Shakes side to side, as for a wrong answer.', icon: '↔', tone: 'look', kinds: ['closed', 'box', 'text'], durationSec: 0.8, steps: keyframes('x', [0, -10, 10, -8, 8, 0], 'inOutQuad'), source: CORE },
  { id: 'wiggle', label: 'Wiggle', description: 'Tilts left and right to catch the eye.', icon: '〰', tone: 'look', kinds: ['closed', 'box', 'text'], durationSec: 0.9, steps: keyframes('rotate', [0, -8, 8, -5, 0], 'inOutQuad'), source: CORE },
  { id: 'heartbeat', label: 'Heartbeat', description: 'Two quick beats.', icon: '♥', tone: 'look', kinds: ['closed', 'box', 'text'], durationSec: 1.2, steps: keyframes('scale', [1, 1.25, 1, 1.15, 1], 'inOutQuad'), source: CORE },
  { id: 'blink', label: 'Blink', description: 'Flashes twice.', icon: '◑', tone: 'look', kinds: ALL, durationSec: 1.2, steps: keyframes('opacity', [1, 0.2, 1, 0.2, 1], 'linear'), source: CORE },
  { id: 'float', label: 'Float', description: 'Drifts up and settles, slowly.', icon: '☁', tone: 'look', kinds: ['closed', 'box', 'text'], durationSec: 2, steps: keyframes('y', [0, -14, 0], 'inOutQuad'), source: CORE },
  { id: 'swing', label: 'Swing', description: 'Swings like a sign on a hinge.', icon: '⟲', tone: 'look', kinds: ['closed', 'box', 'text'], durationSec: 1.2, steps: keyframes('rotate', [0, 15, -10, 5, 0], 'inOutQuad'), source: CORE },
  { id: 'rubberBand', label: 'Rubber band', description: 'Stretches and snaps back.', icon: '⇔', tone: 'look', kinds: ['closed', 'box', 'text'], durationSec: 1, steps: keyframes('scale', [1, 1.25, 0.85, 1.1, 1], 'outQuad'), source: CORE },
  ...TINTS.map(([id, label, hex, description]): EffectDef => ({ id, label, description, icon: '◉', tone: 'fill', kinds: ['closed', 'box', 'text', 'arrow', 'path'], durationSec: 0.8, steps: tintSteps(PLAIN_SHAPE, hex), stepsOf: (element) => tintSteps(element, hex), source: CORE })),
];

const CORE_EFFECTS: EffectDef[] = CORE_DRAFTS.map((effect) => ({ ...effect, durationSec: readable(effect.durationSec, effect.steps.length) }));

// The inspector's ready-made movements, as cards of their own. Draw is left out: it is the builder's Draw in.
const PRESET_CARDS: EffectDef[] = MOTION_PRESETS.filter((preset) => preset.effect !== 'draw').map((preset): EffectDef => ({
  id: `preset-${preset.effect}`,
  label: preset.effect.charAt(0).toUpperCase() + preset.effect.slice(1),
  description: 'A ready-made movement.',
  icon: '➜',
  tone: 'look',
  kinds: ALL,
  durationSec: preset.durationSec,
  steps: whole(preset.from, preset.to, preset.easing),
  source: CORE,
}));

const PACK_PROPERTY: Record<string, string> = { translateX: 'x', translateY: 'y', rotate: 'rotate', scale: 'scale', opacity: 'opacity' };
const PACK_EASING: Record<string, string> = { linear: 'linear', easeInQuad: 'inQuad', easeOutQuad: 'outQuad', easeInOutQuad: 'inOutQuad', easeInOutSine: 'inOutQuad' };

// A pack effect is a list of keyframes per property; each pair of neighbours is one step, so the effect plays through them.
function packSteps(anime: Record<string, number[] | string | undefined>): EffectStep[] {
  const tracks = Object.entries(PACK_PROPERTY).flatMap(([prop, key]) => (Array.isArray(anime[prop]) && (anime[prop] as number[]).length >= 2 ? [[key, anime[prop] as number[]] as const] : []));
  const count = Math.max(0, ...tracks.map(([, values]) => values.length - 1));
  const easing = PACK_EASING[String(anime.easing ?? '')] ?? 'outQuad';
  return Array.from({ length: count }, (_, index) => ({
    from: Object.fromEntries(tracks.map(([key, values]) => [key, values[index]])),
    to: Object.fromEntries(tracks.map(([key, values]) => [key, values[index + 1]])),
    easing,
    at: index / count,
    span: 1 / count,
  }));
}

function packEffects(): EffectDef[] {
  return listPacks().flatMap((pack) => (pack.effects ?? []).map((effect): EffectDef => {
    const steps = packSteps(effect.anime as Record<string, number[] | string | undefined>);
    return {
      id: `${pack.id}/${effect.id}`,
      label: effect.label.en,
      description: effect.description.en,
      icon: effect.icon,
      tone: effect.tone,
      kinds: effect.kinds,
      durationSec: readable(effect.duration / 1000, steps.length),
      steps,
      source: pack.id,
    };
  }));
}

export const EFFECTS: EffectDef[] = [...CORE_EFFECTS, ...PRESET_CARDS, ...packEffects()];

const SHAPE_KIND: Record<string, ObjectKind> = {
  circle: 'closed', ellipse: 'closed', diamond: 'closed', triangle: 'closed', pointer: 'closed',
  box: 'box', rounded: 'box', line: 'path', arrow: 'path', text: 'text', heading: 'text', caption: 'text', note: 'text',
};
const SVG_KIND: Partial<Record<VisualElementSpec['kind'], ObjectKind>> = {
  circle: 'closed', ellipse: 'closed', path: 'path', line: 'path', polygon: 'closed', polyline: 'path',
  text: 'text', tspan: 'text', math: 'text', bubble: 'text',
};

// What an effect sees an object as: a connector is an arrow, a pack object has the kind its pack gives it.
export function objectKindOf(element: VisualElementSpec): ObjectKind {
  const { link, shape, pack } = element.builder ?? {};
  if (link) return 'arrow';
  const kind = SVG_KIND[element.kind] ?? 'box';
  if (shape === 'pack') return packObjectByRef(pack)?.kind ?? kind;
  return (shape && SHAPE_KIND[shape]) || kind;
}

export const effectsFor = (kind: ObjectKind): EffectDef[] => EFFECTS.filter((effect) => effect.kinds.includes(kind));

const capitalised = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

// A name for any effect id the lesson holds, including presets from the inspector and effects of packs not loaded.
export const effectLabel = (id: string): string => EFFECTS.find((effect) => effect.id === id)?.label ?? capitalised((id.split('/').pop() ?? id).replace(/^preset-/, ''));

// Puts an effect on an object, starting at a time. The effect is fitted inside the object's own window, so a start past
// the object's end, or a length that runs past it, is pulled back rather than written. Anything that does not fit comes back as the same spec.
export function applyEffect(spec: VisualSpec, effectId: string, targetId: string, startSec: number, durationSec?: number): VisualSpec {
  const effect = EFFECTS.find((candidate) => candidate.id === effectId);
  const target = spec.elements.find((element) => element.id === targetId);
  if (!effect || !target || !effect.kinds.includes(objectKindOf(target))) return spec;
  const slot = fitWindow(target.timing, startSec, durationSec ?? effect.durationSec);
  // Steps are placed in whole frames counted from the window's start, so the last step ends inside the window.
  const base = toFrames(slot.startTime);
  const length = toFrames(slot.duration);
  const frameAt = (fraction: number): number => base + Math.round(fraction * length);
  const group = freshId(spec, effect.id.replace('/', '-'));
  const drawn = withOverlay(prepared(spec, effect, targetId), effect, target, group);
  if (!drawn) return spec;
  const steps = effect.stepsOf ? effect.stepsOf(target) : effect.steps;
  return steps.reduce((current, step): VisualSpec => {
    const motion: VisualMotionSpec = {
      id: freshId(current, 'motion'),
      targets: [drawn.playsOn],
      effect: effect.id,
      from: { ...step.from },
      to: { ...step.to },
      easing: step.easing,
      timing: { startTime: fromFrames(frameAt(step.at)), duration: Math.max(MIN_CLIP_SECONDS, fromFrames(frameAt(step.at + step.span) - frameAt(step.at))) },
      group,
      ...(step.ridesOwner ? { path: { along: targetId } } : {}),
    };
    return { ...current, motions: [...current.motions, motion] };
  }, drawn.spec);
}

// The attributes and style an effect needs on its object before it can play (a unit dash for a draw-in).
function prepared(spec: VisualSpec, effect: EffectDef, targetId: string): VisualSpec {
  if (!effect.prepare) return spec;
  return { ...spec, elements: spec.elements.map((element) => (element.id === targetId ? { ...element, attrs: { ...element.attrs, ...effect.prepare?.attrs }, style: { ...element.style, ...effect.prepare?.style } } : element)) };
}

// An overlay effect adds its drawing as a part of the object and plays on it; any other effect plays on the object.
function withOverlay(spec: VisualSpec, effect: EffectDef, target: VisualElementSpec, group: string): { spec: VisualSpec; playsOn: string } | null {
  if (!effect.overlay) return { spec, playsOn: target.id };
  const overlay = overlayElement(effect.overlay, target, freshId(spec, `${target.id}-${effect.overlay}`), group);
  if (!overlay) return null;
  return { spec: { ...spec, elements: [...spec.elements, overlay] }, playsOn: overlay.id };
}

// Removes an effect's steps, and the drawing it added once none of its steps is left.
export function removeEffect(spec: VisualSpec, motionIds: readonly string[]): VisualSpec {
  const motions = spec.motions.filter((motion) => !motionIds.includes(motion.id));
  const groups = new Set(spec.motions.filter((motion) => motionIds.includes(motion.id) && motion.group).map((motion) => motion.group as string));
  const gone = new Set([...groups].filter((group) => !motions.some((motion) => motion.group === group)).flatMap((group) => overlaysOf(spec, group)));
  return { ...spec, elements: spec.elements.filter((element) => !gone.has(element.id)), motions };
}
