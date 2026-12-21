import type { ClipVisualElementSpec as VisualElementSpec, VisualMotionSpec, VisualNarrationSpec, ClipVisualSpec as VisualSpec, VisualTiming } from '../types/visualSpec';
import { valueAt } from './easing';
import { duplicateAudio, retimeAudio, splitAudio } from './audioClips';
import { clipProgress, lessonLengthOf, pinOpenEnds, settleOpenEnds } from './clipTime';
import { deriveTracks, trackOf, type ClipKind, type ClipRef } from './deriveTracks';

export type { ClipKind, ClipRef } from './deriveTracks';
import { childrenIds, groupIds } from './elementGroups';
import { fitEffectsToElement } from './effectWindow';
import { moveTiming, snapTime, splitTiming, trimLeftTiming, trimRightTiming } from './timingMath';

// Shortest a clip may become, in seconds, so it stays grabbable and visible on the timeline.
export const MIN_CLIP_SECONDS = 0.05;


// A fresh id that no existing clip of any kind uses, built from a readable prefix.
export function freshId(spec: VisualSpec, prefix: string): string {
  const taken = new Set<string>([
    ...spec.elements.map((element) => element.id),
    ...spec.motions.map((motion) => motion.id),
    ...spec.narrations.map((narration) => narration.id),
    ...(spec.audio ?? []).map((clip) => clip.id),
  ]);
  let counter = 1;
  while (taken.has(`${prefix}-${counter}`)) counter += 1;
  return `${prefix}-${counter}`;
}

// An element's window changes with its parts: they take the owner's new window, so a label never outlives its shape.
function setElementWindow(spec: VisualSpec, id: string, apply: (timing: VisualTiming) => VisualTiming): VisualSpec {
  const owner = spec.elements.find((element) => element.id === id);
  if (!owner) return spec;
  const timing = apply(owner.timing);
  const parts = new Set(childrenIds(spec, id));
  return { ...spec, elements: spec.elements.map((element) => (element.id === id || parts.has(element.id) ? { ...element, timing } : element)) };
}

// A moved object takes its effects with it, so each keeps its place inside the object. An effect shared with an object
// that stayed put does not move.
function carryEffects(spec: VisualSpec, id: string, deltaSec: number): VisualSpec {
  const moved = new Set([id, ...childrenIds(spec, id)]);
  return {
    ...spec,
    motions: spec.motions.map((motion) => (motion.targets.every((target) => moved.has(target))
      ? { ...motion, timing: { ...motion.timing, startTime: Math.max(0, motion.timing.startTime + deltaSec) } }
      : motion)),
  };
}

// Moves or resizes one clip. Times are clamped: a start is never negative and a length never drops below the minimum.
export function setTiming(input: VisualSpec, kind: ClipKind, id: string, patch: Partial<VisualTiming>): VisualSpec {
  // Settled first, so a move or a Length is measured against the lesson as it is now, not a stored snapshot.
  const spec = settleOpenEnds(input);
  const apply = (timing: VisualTiming): VisualTiming => {
    const startTime = Math.max(0, patch.startTime ?? timing.startTime);
    const duration = Math.max(MIN_CLIP_SECONDS, patch.duration ?? timing.duration);
    // Only a patch that says so ends an open end; a move carries no flag and keeps it.
    const toEnd = patch.toEnd ?? timing.toEnd;
    return toEnd ? { startTime, duration, toEnd: true } : { startTime, duration };
  };
  // An object's effects live in its window, so a changed window fits them back in rather than leaving them outside it.
  if (kind === 'element') {
    const old = spec.elements.find((element) => element.id === id)?.timing;
    const next = setElementWindow(spec, id, apply);
    if (!old) return next;
    const now = apply(old);
    // Same length at a new start is a move; a trim changes the length and leaves the effects where they play.
    const isMove = Math.abs(now.duration - old.duration) < EPSILON && now.startTime !== old.startTime;
    return fitEffectsToElement(isMove ? carryEffects(next, id, now.startTime - old.startTime) : next, id);
  }
  if (kind === 'motion') return { ...spec, motions: spec.motions.map((motion) => (motion.id === id ? { ...motion, timing: apply(motion.timing) } : motion)) };
  if (kind === 'audio') return { ...spec, audio: (spec.audio ?? []).map((clip) => (clip.id === id ? retimeAudio(clip, apply(clip.timing)) : clip)) };
  return { ...spec, narrations: spec.narrations.map((narration) => (narration.id === id ? { ...narration, timing: apply(narration.timing) } : narration)) };
}

// A connector cannot outlive a shape it joins, so links touching the removed shape go with it (and their labels), and no other link.
function removeElement(spec: VisualSpec, id: string): VisualSpec {
  const gone = new Set(groupIds(spec, id));
  for (const element of spec.elements) {
    const link = element.builder?.link;
    if (link && (gone.has(link.from) || gone.has(link.to))) groupIds(spec, element.id).forEach((member) => gone.add(member));
  }
  return { ...spec, elements: spec.elements.filter((element) => !gone.has(element.id)), motions: spec.motions.map((motion) => ({ ...motion, targets: motion.targets.filter((target) => !gone.has(target)) })).filter((motion) => motion.targets.length > 0) };
}

export function removeClip(spec: VisualSpec, kind: ClipKind, id: string): VisualSpec {
  if (kind === 'element') return removeElement(spec, id);
  if (kind === 'motion') return { ...spec, motions: spec.motions.filter((motion) => motion.id !== id) };
  if (kind === 'audio') return { ...spec, audio: (spec.audio ?? []).filter((clip) => clip.id !== id) };
  return { ...spec, narrations: spec.narrations.filter((narration) => narration.id !== id) };
}

// A copy starts right after the original ends, so duplicating never lands on top of it.
function duplicateMotion(spec: VisualSpec, id: string): VisualSpec {
  const original = spec.motions.find((motion) => motion.id === id);
  if (!original) return spec;
  const copy: VisualMotionSpec = { ...original, id: freshId(spec, 'motion'), timing: { startTime: original.timing.startTime + original.timing.duration, duration: original.timing.duration } };
  return { ...spec, motions: [...spec.motions, copy] };
}

// A cut splits one motion in two at a lesson time. The values match at the cut, so the motion carries on without a jump.
function splitMotion(spec: VisualSpec, id: string, atSeconds: number): VisualSpec {
  const original = spec.motions.find((motion) => motion.id === id);
  if (!original) return spec;
  // Only a cut that leaves a real length on both sides makes two clips; the lengths are compared in whole frames.
  const halves = splitTiming(original.timing, atSeconds);
  if (!halves) return spec;
  const progress = clipProgress(original.timing, halves[1].startTime);
  const midpoint: Record<string, number> = {};
  for (const key of Object.keys(original.from)) {
    midpoint[key] = valueAt(original, key, progress) ?? original.from[key];
  }
  const first: VisualMotionSpec = { ...original, to: midpoint, timing: halves[0] };
  const second: VisualMotionSpec = { ...original, id: freshId({ ...spec, motions: [...spec.motions, first] }, 'motion'), from: midpoint, timing: halves[1] };
  return { ...spec, motions: spec.motions.flatMap((motion) => (motion.id === id ? [first, second] : [motion])) };
}

function addNarration(spec: VisualSpec, narration: VisualNarrationSpec): VisualSpec {
  return { ...spec, narrations: [...spec.narrations, narration] };
}

// A new subtitle line at a moment, three seconds long, with the words it starts with. It runs at least to the current lesson
// end: a fixed clip is the only thing that can carry the lesson length once open-ended clips stop sizing it.
// With seconds (a spoken line), the clip is exactly that long.
export function addNarrationAt(spec: VisualSpec, startSec: number, text: string, seconds?: number): VisualSpec {
  const startTime = Math.max(0, startSec);
  const duration = seconds ?? Math.max(3, lessonLengthOf(spec) - startTime);
  return addNarration(spec, { id: freshId(spec, 'narration'), text, timing: { startTime, duration } });
}

// Changes the words of one line. Empty words would leave an invisible clip, so they change nothing.
export function setNarrationText(spec: VisualSpec, id: string, text: string): VisualSpec {
  const words = text.trim();
  if (!words || !spec.narrations.some((line) => line.id === id)) return spec;
  return { ...spec, narrations: spec.narrations.map((line) => (line.id === id ? { ...line, text: words } : line)) };
}

export function setElementFlags(spec: VisualSpec, id: string, flags: { hidden?: boolean; locked?: boolean }): VisualSpec {
  const group = new Set(groupIds(spec, id));
  return { ...spec, elements: spec.elements.map((element) => (group.has(element.id) ? { ...element, ...flags } : element)) };
}


export type EditMode = 'move' | 'trimLeft' | 'trimRight';

export interface TimingEdit {
  ref: ClipRef;
  mode: EditMode;
  /** The raw pointer delta in seconds. */
  deltaSec: number;
  /** Magnet distance in seconds; 0 turns snapping off. */
  magnetSec: number;
  /** The playhead is a snap candidate. */
  playheadSec: number;
  ripple: boolean;
}

export interface TimingEditResult {
  spec: VisualSpec;
  /** The edge the edit snapped to, for the guide line; null when nothing snapped. */
  guideSec: number | null;
}

const KINDS: readonly ClipKind[] = ['element', 'motion', 'narration', 'audio'];
const EPSILON = 1e-9;

interface TimedClip {
  id: string;
  timing: VisualTiming;
}

const CLIPS_OF: Record<ClipKind, (spec: VisualSpec) => TimedClip[]> = { element: (spec) => spec.elements, motion: (spec) => spec.motions, narration: (spec) => spec.narrations, audio: (spec) => spec.audio ?? [] };
const clipsOf = (spec: VisualSpec, kind: ClipKind): TimedClip[] => CLIPS_OF[kind](spec);
const timingOfRef = (spec: VisualSpec, ref: ClipRef): VisualTiming | undefined => clipsOf(settleOpenEnds(spec), ref.kind).find((clip) => clip.id === ref.id)?.timing;
const endOf = (timing: VisualTiming): number => timing.startTime + timing.duration;
const sameTiming = (a: VisualTiming, b: VisualTiming): boolean => a.startTime === b.startTime && a.duration === b.duration;

// Every clip edge except the moving clip's own, plus the playhead. Excluding the clip itself stops a small drag from snapping back to where it began.
export function snapCandidates(spec: VisualSpec, exclude: ClipRef, playheadSec: number): number[] {
  const others = KINDS.flatMap((kind) => clipsOf(spec, kind).filter((clip) => kind !== exclude.kind || clip.id !== exclude.id));
  const edges = [playheadSec, ...others.flatMap((clip) => [clip.timing.startTime, endOf(clip.timing)])];
  // Edges from float sums can differ in the last bit, so equal edges are matched by their rounded value.
  const unique = new Map(edges.map((edge) => [Math.round(edge / EPSILON), edge] as const));
  return [...unique.values()].sort((a, b) => a - b);
}

// Narrations are one subtitle at a time, so a clip stops at its neighbours' edges. A move keeps its length; a trim is cut.
export function clampNarrationOverlap(spec: VisualSpec, id: string, proposed: VisualTiming): VisualTiming {
  const current = spec.narrations.find((narration) => narration.id === id);
  if (!current) return proposed;
  const others = spec.narrations.filter((narration) => narration.id !== id);
  const before = others.filter((narration) => narration.timing.startTime <= current.timing.startTime).sort((a, b) => b.timing.startTime - a.timing.startTime)[0];
  const after = others.filter((narration) => narration.timing.startTime > current.timing.startTime).sort((a, b) => a.timing.startTime - b.timing.startTime)[0];
  const low = before ? endOf(before.timing) : 0;
  const high = after ? after.timing.startTime : Infinity;
  if (proposed.duration === current.timing.duration) {
    return { startTime: Math.max(low, Math.min(proposed.startTime, high - proposed.duration)), duration: proposed.duration };
  }
  const startTime = Math.max(proposed.startTime, low);
  return { startTime, duration: Math.max(MIN_CLIP_SECONDS, Math.min(endOf(proposed), high) - startTime) };
}

// A move snaps whichever of its two edges is nearer a candidate; on a tie the earlier candidate wins.
function snapMove(rawStart: number, duration: number, candidates: readonly number[], magnetSec: number): { start: number; guide: number } | null {
  const start = snapTime(rawStart, candidates, magnetSec);
  const end = snapTime(rawStart + duration, candidates, magnetSec);
  if (start.snappedTo === null && end.snappedTo === null) return null;
  if (end.snappedTo === null || start.snappedTo === null) {
    return end.snappedTo === null ? { start: start.time, guide: start.snappedTo! } : { start: end.time - duration, guide: end.snappedTo };
  }
  const startGap = Math.abs(rawStart - start.snappedTo);
  const endGap = Math.abs(rawStart + duration - end.snappedTo);
  const useEnd = Math.abs(startGap - endGap) <= EPSILON ? end.snappedTo < start.snappedTo : endGap < startGap;
  return useEnd ? { start: end.snappedTo - duration, guide: end.snappedTo } : { start: start.snappedTo, guide: start.snappedTo };
}

function editedTiming(old: VisualTiming, edit: TimingEdit, candidates: readonly number[]): { timing: VisualTiming; guideSec: number | null } {
  if (edit.mode === 'move') {
    const snapped = snapMove(old.startTime + edit.deltaSec, old.duration, candidates, edit.magnetSec);
    if (snapped) return { timing: { startTime: Math.max(0, snapped.start), duration: old.duration }, guideSec: snapped.guide };
    return { timing: moveTiming(old, edit.deltaSec), guideSec: null };
  }
  if (edit.mode === 'trimLeft') {
    const edge = snapTime(old.startTime + edit.deltaSec, candidates, edit.magnetSec);
    return { timing: trimLeftTiming(old, edge.time - old.startTime), guideSec: edge.snappedTo };
  }
  const edge = snapTime(endOf(old) + edit.deltaSec, candidates, edit.magnetSec);
  return { timing: trimRightTiming(old, edge.time - endOf(old)), guideSec: edge.snappedTo };
}

// Shifts the clips on a lane that start at or after `fromSec`. Used by ripple edits, after the edited clip has moved.
function rippleAfter(spec: VisualSpec, laneRefs: readonly ClipRef[], anchor: ClipRef, fromSec: number, deltaSec: number): VisualSpec {
  let next = spec;
  for (const ref of laneRefs) {
    if (ref.kind === anchor.kind && ref.id === anchor.id) continue;
    const timing = timingOfRef(spec, ref);
    if (timing && timing.startTime >= fromSec - EPSILON) next = setTiming(next, ref.kind, ref.id, { startTime: timing.startTime + deltaSec });
  }
  return next;
}

// Ripple moves the clips on the edited clip's own track (V2, V1 or A1), as the timeline shows them before the edit.
// Effects have no track, so they ripple together as one group.
function laneRefsOf(spec: VisualSpec, ref: ClipRef): ClipRef[] {
  const track = trackOf(deriveTracks(spec), ref);
  if (track) return track.clips.map((clip) => clip.ref);
  return ref.kind === 'motion' ? spec.motions.map((motion): ClipRef => ({ kind: 'motion', id: motion.id })) : [];
}

// One drag or trim, with the magnet, the narration rule and ripple applied. Returns the same spec object when nothing changed.
export function applyTimingEdit(spec: VisualSpec, edit: TimingEdit): TimingEditResult {
  const old = timingOfRef(spec, edit.ref);
  if (!old) return { spec, guideSec: null };
  const candidates = edit.magnetSec > 0 ? snapCandidates(spec, edit.ref, edit.playheadSec) : [];
  const { timing, guideSec } = editedTiming(old, edit, candidates);
  const clamped = edit.ref.kind === 'narration' ? clampNarrationOverlap(spec, edit.ref.id, timing) : timing;
  if (sameTiming(old, clamped)) return { spec, guideSec: null };
  // A hand edit pins the whole timeline first: otherwise a moved clip changes length and a longer lesson stretches the rest.
  const moved = setTiming(pinOpenEnds(spec), edit.ref.kind, edit.ref.id, { startTime: clamped.startTime, duration: clamped.duration });
  const rippleDelta = edit.mode === 'move' ? clamped.startTime - old.startTime : clamped.duration - old.duration;
  if (!edit.ripple || edit.mode === 'trimLeft') return { spec: moved, guideSec };
  return { spec: rippleAfter(moved, laneRefsOf(spec, edit.ref), edit.ref, endOf(old), rippleDelta), guideSec };
}

// Copies of an owner's parts for a copy of the owner: new ids that follow the owner's, linked to the copy, in its window.
function copyParts(spec: VisualSpec, ownerId: string, newOwnerId: string, timing: VisualTiming): VisualElementSpec[] {
  let taken = spec;
  return spec.elements.filter((element) => element.builder?.parent === ownerId).map((part) => {
    const id = part.id.startsWith(ownerId) ? `${newOwnerId}${part.id.slice(ownerId.length)}` : freshId(taken, part.kind);
    const copy: VisualElementSpec = { ...part, id, builder: { ...part.builder, parent: newOwnerId }, timing };
    taken = { ...taken, elements: [...taken.elements, copy] };
    return copy;
  });
}

// Cuts an element in two. Later motions follow the new half; a motion that spans the cut is split with it.
function splitElement(spec: VisualSpec, id: string, halves: [VisualTiming, VisualTiming]): VisualSpec {
  const original = spec.elements.find((element) => element.id === id);
  if (!original) return spec;
  const newId = freshId(spec, original.kind);
  const cut = halves[1].startTime;
  const parts = new Set(childrenIds(spec, id));
  const copies = copyParts(spec, id, newId, halves[1]);
  let next: VisualSpec = { ...spec, elements: [...spec.elements.flatMap((element) => (element.id === id ? [{ ...original, timing: halves[0] }, { ...original, id: newId, timing: halves[1] }] : [parts.has(element.id) ? { ...element, timing: halves[0] } : element])), ...copies] };
  const follow = (targets: string[]): string[] => targets.map((target) => (target === id ? newId : target));
  for (const motion of spec.motions.filter((candidate) => candidate.targets.includes(id))) {
    if (motion.timing.startTime >= cut - EPSILON) {
      next = { ...next, motions: next.motions.map((candidate) => (candidate.id === motion.id ? { ...candidate, targets: follow(candidate.targets) } : candidate)) };
      continue;
    }
    const split = splitMotion(next, motion.id, cut);
    const index = split.motions.findIndex((candidate) => candidate.id === motion.id);
    next = split === next ? next : { ...split, motions: split.motions.map((candidate, at) => (at === index + 1 ? { ...candidate, targets: follow(candidate.targets) } : candidate)) };
  }
  return next;
}

// D-02: every clip kind splits at a lesson time. The same spec object comes back when the cut would leave a piece too short.
export function splitClip(spec: VisualSpec, ref: ClipRef, atSec: number): VisualSpec {
  if (ref.kind === 'motion') return splitMotion(spec, ref.id, atSec);
  const timing = timingOfRef(spec, ref);
  const halves = timing && splitTiming(timing, atSec);
  if (!halves) return spec;
  if (ref.kind === 'element') return splitElement(spec, ref.id, halves);
  if (ref.kind === 'audio') return splitAudio(spec, ref.id, halves);
  const original = spec.narrations.find((narration) => narration.id === ref.id)!;
  const copy = { ...original, id: freshId(spec, 'narration'), timing: halves[1] };
  return { ...spec, narrations: spec.narrations.flatMap((narration) => (narration.id === ref.id ? [{ ...original, timing: halves[0] }, copy] : [narration])) };
}

// D-02: a copy starts where the original ends. An element copy does not bring its motions along.
export function duplicateClip(spec: VisualSpec, ref: ClipRef): VisualSpec {
  if (ref.kind === 'motion') return duplicateMotion(spec, ref.id);
  const timing = timingOfRef(spec, ref);
  if (!timing) return spec;
  const copyTiming = { startTime: endOf(timing), duration: timing.duration };
  if (ref.kind === 'audio') return duplicateAudio(spec, ref.id, copyTiming);
  if (ref.kind === 'narration') {
    const original = spec.narrations.find((narration) => narration.id === ref.id)!;
    const copy = { ...original, id: freshId(spec, 'narration'), timing: copyTiming };
    return { ...spec, narrations: spec.narrations.flatMap((narration) => (narration.id === ref.id ? [narration, copy] : [narration])) };
  }
  const original = spec.elements.find((element) => element.id === ref.id)!;
  const copy = { ...original, id: freshId(spec, original.kind), timing: copyTiming };
  const parts = copyParts(spec, ref.id, copy.id, copyTiming);
  return { ...spec, elements: [...spec.elements.flatMap((element) => (element.id === ref.id ? [element, copy] : [element])), ...parts] };
}

// A move of one clip carried over to the others picked with it: each keeps its distance to the dragged clip, by the
// distance the dragged clip really travelled after snapping. None goes before the lesson's start.
export function applyGroupMove(spec: VisualSpec, edit: TimingEdit, others: readonly ClipRef[]): TimingEditResult {
  const result = applyTimingEdit(spec, edit);
  const before = timingOfRef(spec, edit.ref);
  const after = timingOfRef(result.spec, edit.ref);
  if (edit.mode !== 'move' || !before || !after || others.length === 0) return result;
  const delta = after.startTime - before.startTime;
  if (Math.abs(delta) < EPSILON) return result;
  const moved = others.reduce((current, ref) => {
    if (ref.kind === edit.ref.kind && ref.id === edit.ref.id) return current;
    const timing = timingOfRef(spec, ref);
    return timing ? setTiming(current, ref.kind, ref.id, { startTime: Math.max(0, timing.startTime + delta), duration: timing.duration }) : current;
  }, result.spec);
  return { spec: moved, guideSec: result.guideSec };
}
