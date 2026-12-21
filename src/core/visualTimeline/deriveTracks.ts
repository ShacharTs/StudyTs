import type { ClipVisualElementSpec as VisualElementSpec, ClipVisualSpec as VisualSpec, VisualTiming } from '../types/visualSpec';
import { settleOpenEnds } from './clipTime';

export type ClipKind = 'element' | 'motion' | 'narration' | 'audio';

export interface ClipRef {
  kind: ClipKind;
  id: string;
}

// The timeline's tracks are derived from the lesson every time, so they are never a second copy of the data. Objects are
// layered, not sorted by kind: each goes to the lowest layer where it does not overlap another object in time, taking the
// objects in the order they are drawn. Objects that overlap therefore stack, with the one drawn later on the higher layer,
// and objects that follow each other share a layer. The number of layers is however many the lesson needs. Narration is
// the one audio track, at the bottom. Effects belong to their object and are edited in the inspector, so they never get a
// track of their own.
type TrackType = 'visual' | 'audio';

/** What a clip is, so the timeline can colour it: shapes and diagrams, text-like objects, or narration. */
export type ClipTone = 'shape' | 'text' | 'narration' | 'audio';

interface TrackClip {
  ref: ClipRef;
  timing: VisualTiming;
  label: string;
  /** Sub-row inside the track. Visual tracks never overlap, so it is 0 there; narrations that overlap in time get different sub-rows. */
  lane: number;
  tone: ClipTone;
}

export interface Track {
  id: string;
  /** The short code used internally to tell the tracks apart: V1, V2... from the bottom layer up, and A1. The UI shows the name instead. */
  code: string;
  /** A stable role name ("layer" or "narration"); the UI maps it to display text, and a layer's number is the number in its code. */
  name: string;
  type: TrackType;
  clips: TrackClip[];
  /** How many sub-rows the clips need; at least 1, so an empty track still has a row. */
  lanes: number;
  locked: boolean;
  hidden: boolean;
}

const EPSILON = 1e-9;
// Elements that annotate the scene read as text; everything else reads as a shape.
const TEXT_KINDS: ReadonlySet<VisualElementSpec['kind']> = new Set(['text', 'bubble', 'math']);

const endOf = (timing: Pick<VisualTiming, 'startTime' | 'duration'>): number => timing.startTime + timing.duration;
const toneOf = (element: VisualElementSpec): ClipTone => (TEXT_KINDS.has(element.kind) || element.builder?.shape === 'pointer' ? 'text' : 'shape');

// First-fit by start time: each clip goes into the first lane that is free when it starts. Touching is not overlapping.
export function packLanes<T extends { timing: Pick<VisualTiming, 'startTime' | 'duration'> }>(clips: readonly T[]): T[][] {
  const lanes: T[][] = [];
  const ends: number[] = [];
  for (const clip of [...clips].sort((a, b) => a.timing.startTime - b.timing.startTime)) {
    const free = ends.findIndex((end) => end <= clip.timing.startTime + EPSILON);
    const lane = free === -1 ? lanes.length : free;
    (lanes[lane] ??= []).push(clip);
    ends[lane] = endOf(clip.timing);
  }
  return lanes;
}

const clipOf = (kind: ClipRef['kind'], id: string, timing: VisualTiming, label: string, tone: ClipTone): TrackClip => ({ ref: { kind, id }, timing, label, lane: 0, tone });

// Narrations are one subtitle at a time but may be laid over each other while editing, so they keep sub-rows.
function narrationTrack(clips: TrackClip[]): Track {
  const lanes = packLanes(clips);
  const placed = lanes.flatMap((lane, index) => lane.map((clip) => ({ ...clip, lane: index })));
  // The sort is stable, and clips that start together sit in different lanes with the spec-earlier one in the lower lane.
  placed.sort((a, b) => a.timing.startTime - b.timing.startTime);
  return { id: 'A1', code: 'A1', name: 'narration', type: 'audio', clips: placed, lanes: Math.max(1, lanes.length), locked: false, hidden: false };
}

// Music and recordings sit on their own track under the narration; clips may overlap (music under a recording), so
// overlapping ones get sub-rows like narrations do.
function soundTrack(clips: TrackClip[]): Track {
  const lanes = packLanes(clips);
  const placed = lanes.flatMap((lane, index) => lane.map((clip) => ({ ...clip, lane: index })));
  placed.sort((a, b) => a.timing.startTime - b.timing.startTime);
  return { id: 'A2', code: 'A2', name: 'audio', type: 'audio', clips: placed, lanes: Math.max(1, lanes.length), locked: false, hidden: false };
}

// One picture track holds every object. Objects that overlap in time sit in sub-lanes inside it, so nothing is hidden and
// the timeline shows a single layer, as a video editor does. It is locked or hidden only when it has objects and every one is.
function pictureTrack(owners: VisualElementSpec[]): Track {
  const clips = owners.map((element) => clipOf('element', element.id, element.timing, element.builder?.name ?? element.id, toneOf(element)));
  const lanes = packLanes(clips);
  const placed = lanes.flatMap((lane, index) => lane.map((clip) => ({ ...clip, lane: index })));
  placed.sort((a, b) => a.timing.startTime - b.timing.startTime);
  const every = (flag: 'locked' | 'hidden'): boolean => owners.length > 0 && owners.every((element) => element[flag] === true);
  return { id: 'V1', code: 'V1', name: 'layer', type: 'visual', clips: placed, lanes: Math.max(1, lanes.length), locked: every('locked'), hidden: every('hidden') };
}

// The picture track, the narration track, then the music and recordings track.
export function deriveTracks(input: VisualSpec): Track[] {
  // Bars are drawn from the stored window, so an open-ended clip is shown with its real end.
  const spec = settleOpenEnds(input);
  // Parts that belong to an object ride on its clip, so only owners get one of their own.
  const owners = spec.elements.filter((element) => !element.builder?.parent);
  const narrations = spec.narrations.map((narration) => clipOf('narration', narration.id, narration.timing, narration.text, 'narration'));
  const sounds = (spec.audio ?? []).map((clip) => clipOf('audio', clip.id, clip.timing, clip.name, 'audio'));
  return [pictureTrack(owners), narrationTrack(narrations), soundTrack(sounds)];
}

export function trackOf(tracks: readonly Track[], ref: ClipRef): Track | undefined {
  return tracks.find((track) => track.clips.some((clip) => clip.ref.kind === ref.kind && clip.ref.id === ref.id));
}
