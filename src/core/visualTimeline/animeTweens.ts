import type { VisualMotionSpec } from '../types/visualSpec';
import { isRecord } from '../shared/valueHelpers';
import { KNOWN_EASINGS } from '../validation/visualSpec/visualSpecValidation';
import { COLOUR_PROPERTIES, isAnimatableKey, type ColourProperty } from './animatableProperties';

// Free tweens for a raw spec, written in the shape of an Anime.js timeline: each entry animates its targets over
// keyframe values with a stagger and its own easing. Entries are plain data. They are checked against the property
// registry and the easing list and then expanded into ordinary motions, so the player, the editor and the export
// all play them the same way and old lectures without `anime` are untouched. No code is ever run.

const MAX_REPEAT = 100;
const MAX_LOOP_CYCLES = 2000;
const STAGGER_FROM = ['first', 'last', 'center'];
const CHANNELS = ['R', 'G', 'B'];
const DEFAULT_EASE = 'outQuad';

interface Expansion {
  motions: VisualMotionSpec[];
  problems: string[];
}

const isSeconds = (value: unknown, min: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min;

const isColour = (name: string): name is ColourProperty => (COLOUR_PROPERTIES as readonly string[]).includes(name);

// The delay before each target starts, from the stagger rule: first (in order), last (in reverse) or center (outward).
function staggerOffsets(count: number, stagger: unknown, where: string): { offsets: number[]; problems: string[] } {
  const none = Array.from({ length: count }, () => 0);
  if (stagger === undefined) return { offsets: none, problems: [] };
  if (!isRecord(stagger) || !isSeconds(stagger.each, 0)) return { offsets: none, problems: [`${where}: stagger needs "each", a number of seconds`] };
  const from = stagger.from ?? 'first';
  if (typeof from !== 'string' || !STAGGER_FROM.includes(from)) return { offsets: none, problems: [`${where}: stagger.from must be first, last or center`] };
  const each = stagger.each;
  const middle = (count - 1) / 2;
  const offsets = none.map((_, index) => {
    const steps = from === 'first' ? index : from === 'last' ? count - 1 - index : Math.abs(index - middle);
    return steps * each;
  });
  return { offsets, problems: [] };
}

// The property keys a tween writes, with one value per key for each keyframe. A colour takes [r, g, b] triples.
function keyframeValues(tween: Record<string, unknown>, where: string): { keys: Array<{ key: string; values: number[] }>; problems: string[] } {
  const property = tween.property;
  if (typeof property !== 'string') return { keys: [], problems: [`${where}: property must be a name such as "x" or "fill"`] };
  const frames = tween.values;
  if (!Array.isArray(frames) || frames.length < 2) return { keys: [], problems: [`${where}: values needs at least two keyframes`] };
  if (isColour(property)) {
    const triples = frames.every((frame) => Array.isArray(frame) && frame.length === 3 && frame.every((channel) => typeof channel === 'number' && Number.isFinite(channel)));
    if (!triples) return { keys: [], problems: [`${where}: a colour keyframe is an [r, g, b] list of numbers from 0 to 255`] };
    const keys = CHANNELS.map((suffix, channel) => ({ key: `${property}${suffix}`, values: frames.map((frame) => (frame as number[])[channel]) }));
    return { keys, problems: [] };
  }
  if (property === 'travel' || !isAnimatableKey(property)) return { keys: [], problems: [`${where}: "${property}" is not a property a tween can animate`] };
  if (!frames.every((frame) => typeof frame === 'number' && Number.isFinite(frame))) return { keys: [], problems: [`${where}: keyframes of "${property}" must be numbers`] };
  return { keys: [{ key: property, values: frames as number[] }], problems: [] };
}

const isDuration = (value: unknown): value is number => isSeconds(value, Number.MIN_VALUE);
const isRepeat = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_REPEAT;
const isEase = (value: unknown): value is string => typeof value === 'string' && (KNOWN_EASINGS as readonly string[]).includes(value);

// One value for every segment, or a list with one value per segment.
function perSegment<T>(value: unknown, steps: number, check: (item: unknown) => item is T): T[] | undefined {
  if (Array.isArray(value)) return value.length === steps && value.every(check) ? value : undefined;
  return check(value) ? Array.from({ length: steps }, () => value) : undefined;
}

// One tween on one target: each pair of neighbouring keyframes becomes one motion. duration and ease may be a list
// (one per segment). repeat plays the tween again that many times after the first, and alternate plays every other
// pass backwards, so a yoyo is alternate with repeat 1.
// One number is the whole tween, split evenly over its steps; a list gives each step its own length.
function segmentDurations(value: unknown, steps: number): number[] | undefined {
  if (Array.isArray(value)) return perSegment(value, steps, isDuration);
  return isDuration(value) ? Array.from({ length: steps }, () => value / steps) : undefined;
}

// The motions of one pass over the keyframes; a backward pass walks the same segments in reverse.
function passMotions(base: { id: string; target: string; tweenIndex: number; cycle: number; start: number; morph?: { to: string } }, keys: Keyframes, durations: number[], eases: string[], back: boolean): VisualMotionSpec[] {
  const steps = durations.length;
  let at = base.start;
  return Array.from({ length: steps }, (_, index) => {
    const step = back ? steps - 1 - index : index;
    const [fromFrame, toFrame] = back ? [step + 1, step] : [step, step + 1];
    const motion: VisualMotionSpec = {
      id: `${base.id}:${base.target}:${base.tweenIndex}:${base.cycle}:${step}`,
      targets: [base.target],
      effect: 'anime',
      group: base.id,
      from: Object.fromEntries(keys.map(({ key, values }) => [key, values[fromFrame]])),
      to: Object.fromEntries(keys.map(({ key, values }) => [key, values[toFrame]])),
      easing: eases[step],
      timing: { startTime: at, duration: durations[step] },
    };
    if (base.morph) motion.morph = base.morph;
    at += durations[step];
    return motion;
  });
}

type Keyframes = Array<{ key: string; values: number[] }>;

// One tween on one target: each pair of neighbouring keyframes becomes one motion. duration and ease may be a list
// (one per segment). repeat plays the tween again that many times after the first, and alternate plays every other
// pass backwards, so a yoyo is alternate with repeat 1.
// A morph tween names the path it blends to; its numbers 0 to 1 say how far.
function morphOf(tween: Record<string, unknown>, where: string): { to: string } | string | undefined {
  if (tween.property !== 'morph') return undefined;
  return typeof tween.path === 'string' && /^\s*M/i.test(tween.path) ? { to: tween.path } : `${where}: a morph tween needs "path", an SVG path string starting with M`;
}

interface TweenOptions { durations: number[]; eases: string[]; delay: number; repeat: number; alternate: boolean; loop: boolean }

// The timing and easing of one tween, checked. Returns the problem to report when something is wrong.
function tweenOptions(tween: Record<string, unknown>, steps: number, where: string): TweenOptions | string {
  const durations = segmentDurations(tween.duration, steps);
  if (!durations) return `${where}: duration needs a number of seconds above 0, or one per keyframe step (${steps})`;
  const eases = perSegment(tween.ease ?? DEFAULT_EASE, steps, isEase);
  if (!eases) return `${where}: unknown ease "${String(tween.ease)}"`;
  const delay = tween.delay ?? 0;
  if (!isSeconds(delay, 0)) return `${where}: delay must be a number of seconds, zero or more`;
  const loop = tween.loop === true;
  const repeat = loop ? 0 : tween.repeat ?? 0;
  if (!isRepeat(repeat)) return `${where}: repeat must be a whole number from 0 to ${MAX_REPEAT}`;
  return { durations, eases, delay: delay as number, repeat, alternate: tween.alternate === true, loop };
}

// One tween on one target: each pair of neighbouring keyframes becomes one motion (see tweenOptions for the timing rules).
function tweenMotions(entry: { id: string; startTime: number }, tween: Record<string, unknown>, where: string, target: string, tweenIndex: number, offset: number, lessonEnd: number): Expansion {
  const { keys, problems } = keyframeValues(tween, where);
  if (problems.length > 0) return { motions: [], problems };
  const options = tweenOptions(tween, keys[0].values.length - 1, where);
  if (typeof options === 'string') return { motions: [], problems: [options] };
  const { durations, eases, delay, alternate, loop } = options;
  const morph = morphOf(tween, where);
  if (typeof morph === 'string') return { motions: [], problems: [morph] };
  const cycleLength = durations.reduce((sum, seconds) => sum + seconds, 0);
  const firstStart = entry.startTime + offset + delay;
  // A loop runs until the lesson's last step ends (lessonEnd), counting the first pass.
  const cycles = loop ? Math.min(MAX_LOOP_CYCLES, Math.max(1, Math.ceil((lessonEnd - firstStart) / cycleLength))) : options.repeat + 1;
  const motions = Array.from({ length: cycles }, (_, cycle) =>
    passMotions({ id: entry.id, target, tweenIndex, cycle, start: firstStart + cycle * cycleLength, morph }, keys, durations, eases, alternate && cycle % 2 === 1),
  ).flat();
  return { motions, problems: [] };
}

// The fields an entry needs before it can be expanded: a start time, targets and tweens.
function entryShapeProblems(entry: Record<string, unknown>, owner: string): string[] {
  const problems: string[] = [];
  if (!isSeconds(entry.startTime, 0)) problems.push(`${owner}: startTime must be a number of seconds, zero or more`);
  if (!Array.isArray(entry.targets) || entry.targets.length === 0 || !entry.targets.every((target) => typeof target === 'string')) {
    problems.push(`${owner}: targets must be a non-empty list of element ids`);
  }
  if (!Array.isArray(entry.tweens) || entry.tweens.length === 0 || !entry.tweens.every(isRecord)) {
    problems.push(`${owner}: tweens must be a non-empty list of objects`);
  }
  return problems;
}

// One entry: its targets, each animated by every tween, offset by the stagger.
function entryMotions(entry: unknown, index: number, lessonEnd: number): Expansion {
  const where = `anime[${index}]`;
  if (!isRecord(entry) || typeof entry.id !== 'string' || entry.id.trim() === '') return { motions: [], problems: [`${where} needs a string "id"`] };
  const owner = `anime "${entry.id}"`;
  const problems = entryShapeProblems(entry, owner);
  if (problems.length > 0) return { motions: [], problems };
  const targets = entry.targets as string[];
  const tweens = entry.tweens as Array<Record<string, unknown>>;
  const stagger = staggerOffsets(targets.length, entry.stagger, owner);
  if (stagger.problems.length > 0) return { motions: [], problems: stagger.problems };
  const startTime = entry.startTime as number;
  const motions: VisualMotionSpec[] = [];
  const failed: string[] = [];
  targets.forEach((target, targetIndex) => {
    tweens.forEach((tween, tweenIndex) => {
      const result = tweenMotions({ id: entry.id as string, startTime }, tween, `${owner}, tween ${tweenIndex}`, target, tweenIndex, stagger.offsets[targetIndex], lessonEnd);
      for (const motion of result.motions) motions.push(motion);
      failed.push(...result.problems);
    });
  });
  return { motions, problems: failed };
}

// The end of the lesson without the free tweens: the latest element, motion or narration that is timed.
function specEnd(value: Record<string, unknown>): number {
  const timed = [value.elements, value.motions, value.narrations].flatMap((list) => (Array.isArray(list) ? list : []));
  const ends = timed.map((item) => {
    const timing = isRecord(item) ? item.timing : undefined;
    return isRecord(timing) && typeof timing.startTime === 'number' && typeof timing.duration === 'number' ? timing.startTime + timing.duration : 0;
  });
  return ends.reduce((latest, end) => Math.max(latest, end), 0);
}

// The moment the last motion of an entry finishes, so a later entry can start after it.
const latestEnd = (motions: VisualMotionSpec[]): number => motions.reduce((latest, motion) => Math.max(latest, motion.timing.startTime + motion.timing.duration), 0);

// `after: "<earlier entry id>"` starts this entry when that one ends, plus its startTime as a gap (default 0).
function placeAfter(entry: unknown, ends: Map<string, number>): { entry: unknown; problem?: string } {
  if (!isRecord(entry) || entry.after === undefined) return { entry };
  const owner = `anime "${String(entry.id)}"`;
  const end = typeof entry.after === 'string' ? ends.get(entry.after) : undefined;
  if (end === undefined) return { entry, problem: `${owner}: after must name an earlier entry with motions` };
  const gap = entry.startTime ?? 0;
  if (typeof gap !== 'number' || !Number.isFinite(gap)) return { entry, problem: `${owner}: startTime is the gap after "${String(entry.after)}", a number of seconds` };
  return { entry: { ...entry, startTime: end + gap } };
}

/** Expands the optional `anime` list of a raw spec into motions. Other specs pass through unchanged. */
export function expandAnimeTweens(value: unknown): { value: unknown; problems: string[] } {
  if (!isRecord(value) || value.anime === undefined) return { value, problems: [] };
  const { anime, ...rest } = value;
  if (!Array.isArray(anime)) return { value: rest, problems: ['anime must be a list of tween entries'] };
  const motions: VisualMotionSpec[] = [];
  const problems: string[] = [];
  const ids = new Set<string>();
  const ends = new Map<string, number>();
  let lessonEnd = specEnd(rest);
  anime.forEach((entry, index) => {
    const id = isRecord(entry) && typeof entry.id === 'string' ? entry.id : undefined;
    if (id !== undefined && ids.has(id)) problems.push(`duplicate anime id "${id}"`);
    if (id !== undefined) ids.add(id);
    const placed = placeAfter(entry, ends);
    if (placed.problem) problems.push(placed.problem);
    const result = entryMotions(placed.entry, index, lessonEnd);
    for (const motion of result.motions) motions.push(motion);
    problems.push(...result.problems);
    if (id !== undefined && result.motions.length > 0) {
      const end = latestEnd(result.motions);
      ends.set(id, end);
      lessonEnd = Math.max(lessonEnd, end);
    }
  });
  const existing = Array.isArray(rest.motions) ? rest.motions : [];
  return { value: { ...rest, motions: [...existing, ...motions] }, problems };
}
