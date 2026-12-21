import type { ClipVisualSpec as VisualSpec, VisualTiming } from '../types/visualSpec';

// Progress of a clip at a lesson time, in [0, 1]: 0 before the clip starts, 1 once it has ended.
// This is the one place the clip window is turned into progress, so the engine and the editor agree.
export function clipProgress(timing: VisualTiming, lessonSeconds: number): number {
  const raw = (lessonSeconds - timing.startTime) / timing.duration;
  return Math.min(1, Math.max(0, raw));
}

// A clip is active while the lesson time falls inside its window; the end is exclusive, except when the clip ends at
// the lesson end, so the last frame of a lesson still shows what runs until the end instead of a blank stage.
// An open-ended clip ends at the lesson end whatever its stored duration says.
export function isActive(timing: VisualTiming, lessonSeconds: number, lessonEnd?: number): boolean {
  const end = timing.toEnd && lessonEnd !== undefined ? lessonEnd : timing.startTime + timing.duration;
  if (lessonSeconds < timing.startTime) return false;
  return lessonSeconds < end || (end === lessonEnd && lessonSeconds === end);
}

// Same as the default clip length, so an open-ended clip that nothing else sizes still lasts a usable time.
// Kept here, not imported from elementEdits, so this module stays free of editing imports.
const OPEN_END_MIN_SECONDS = 4;

// The lesson ends when its fixed clips do; an empty lesson has no length. An open-ended clip that starts before that end
// runs to it and adds nothing. One that starts at or after it is the only thing sizing that stretch of the lesson, so it
// contributes its default length; otherwise it would sit past the end and never show.
export function lessonLength(timings: Array<VisualTiming>): number {
  const fixedEnd = timings.reduce((longest, timing) => (timing.toEnd ? longest : Math.max(longest, timing.startTime + timing.duration)), 0);
  return timings.reduce((longest, timing) => (timing.toEnd && timing.startTime >= fixedEnd ? Math.max(longest, timing.startTime + OPEN_END_MIN_SECONDS) : longest), fixedEnd);
}

// The one lesson length the editor, the player and the export share. An effect on an open-ended object is left out: it sits
// inside that object's window, which is the lesson end, so counting it would shrink the lesson to the effect's end.
// A spec with no open-ended clips counts every clip, as before.
export function lessonLengthOf(spec: VisualSpec): number {
  const openIds = new Set(spec.elements.filter((element) => element.timing.toEnd).map((element) => element.id));
  const motions = spec.motions.filter((motion) => !motion.targets.some((target) => openIds.has(target)));
  return lessonLength([...spec.elements, ...motions, ...spec.narrations, ...(spec.audio ?? [])].map((clip) => clip.timing));
}

// Open-ended clips keep a stored duration only as a snapshot. This writes the window they have in the lesson as it is
// now, so every reader of `duration` (bars, effect bounds, the inspector) sees the real end without knowing the flag.
export function settleOpenEnds(spec: VisualSpec): VisualSpec {
  const clips = [...spec.elements, ...spec.motions, ...spec.narrations];
  if (!clips.some((clip) => clip.timing.toEnd)) return spec;
  const end = lessonLengthOf(spec);
  const settle = <T extends { timing: VisualTiming }>(clip: T): T => (clip.timing.toEnd ? { ...clip, timing: { ...clip.timing, duration: end - clip.timing.startTime } } : clip);
  return { ...spec, elements: spec.elements.map(settle), motions: spec.motions.map(settle), narrations: spec.narrations.map(settle) };
}

// Writes every open-ended clip's shown window as a fixed one. Used once the user arranges clips by hand, so that editing
// one clip never resizes another.
export function pinOpenEnds(input: VisualSpec): VisualSpec {
  const spec = settleOpenEnds(input);
  const pin = <T extends { timing: VisualTiming }>(clip: T): T => (clip.timing.toEnd ? { ...clip, timing: { startTime: clip.timing.startTime, duration: clip.timing.duration } } : clip);
  return { ...spec, elements: spec.elements.map(pin), motions: spec.motions.map(pin), narrations: spec.narrations.map(pin) };
}
