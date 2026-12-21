import type { VisualAudioSpec, ClipVisualSpec as VisualSpec, VisualTiming } from '../types/visualSpec';

// Music and recordings on the audio track. A clip is a window onto its file: `offset` says where in the file the window
// opens, so trimming the left edge or cutting a clip in two keeps every piece playing the part of the sound it showed.

const EPSILON = 1e-6;
const endOf = (timing: VisualTiming): number => timing.startTime + timing.duration;

// A new id among every clip of the lesson (objects, effects, captions and sounds).
function audioId(spec: VisualSpec): string {
  const taken = new Set([...spec.elements, ...spec.motions, ...spec.narrations, ...(spec.audio ?? [])].map((clip) => clip.id));
  let counter = 1;
  while (taken.has(`audio-${counter}`)) counter += 1;
  return `audio-${counter}`;
}

// The longest a clip can play from its offset: the rest of its file, when the file's length is known.
const roomOf = (clip: VisualAudioSpec, offset: number): number => (clip.fileDuration === undefined ? Infinity : Math.max(0.05, clip.fileDuration - offset));

/** A new timing for a clip. A move keeps its offset; a trim on the left moves the offset with the edge; no clip outlasts its file. */
export function retimeAudio(clip: VisualAudioSpec, timing: VisualTiming): VisualAudioSpec {
  const old = clip.timing;
  const trimmedLeft = Math.abs(endOf(old) - endOf(timing)) < EPSILON && Math.abs(old.startTime - timing.startTime) > EPSILON;
  const offset = Math.max(0, (clip.offset ?? 0) + (trimmedLeft ? timing.startTime - old.startTime : 0));
  const duration = Math.min(timing.duration, roomOf(clip, offset));
  return { ...clip, offset, timing: { startTime: timing.startTime, duration } };
}

/** Cuts a clip in two; the second piece plays on from where the first stopped in the file. */
export function splitAudio(spec: VisualSpec, id: string, halves: [VisualTiming, VisualTiming]): VisualSpec {
  const original = (spec.audio ?? []).find((clip) => clip.id === id);
  if (!original) return spec;
  const second: VisualAudioSpec = { ...original, id: audioId(spec), offset: (original.offset ?? 0) + halves[0].duration, timing: halves[1] };
  return { ...spec, audio: (spec.audio ?? []).flatMap((clip) => (clip.id === id ? [{ ...original, timing: halves[0] }, second] : [clip])) };
}

/** A copy of a clip that starts where the original ends and plays the same part of the file. */
export function duplicateAudio(spec: VisualSpec, id: string, timing: VisualTiming): VisualSpec {
  const original = (spec.audio ?? []).find((clip) => clip.id === id);
  if (!original) return spec;
  return { ...spec, audio: [...(spec.audio ?? []), { ...original, id: audioId(spec), timing }] };
}

/** Adds a sound file as a clip at a lesson time, as long as the file (or 10 s when its length is unknown). */
export function addAudioClip(spec: VisualSpec, file: { name: string; src: string; duration?: number }, startSec: number): { spec: VisualSpec; id: string } {
  const id = audioId(spec);
  const duration = file.duration && file.duration > 0 ? file.duration : 10;
  const clip: VisualAudioSpec = { id, name: file.name, src: file.src, timing: { startTime: Math.max(0, startSec), duration }, ...(file.duration ? { fileDuration: file.duration } : {}) };
  return { spec: { ...spec, audio: [...(spec.audio ?? []), clip] }, id };
}

/** Changes a clip's volume (0 to 1) or fade length. */
export function setAudioMix(spec: VisualSpec, id: string, patch: Pick<VisualAudioSpec, 'volume' | 'fade'>): VisualSpec {
  return { ...spec, audio: (spec.audio ?? []).map((clip) => (clip.id === id ? { ...clip, ...patch } : clip)) };
}

/** How loud a clip is at a moment of the lesson: its volume, raised over the fade at the start and lowered at the end. */
export function audioGainAt(clip: VisualAudioSpec, seconds: number): number {
  const volume = clip.volume ?? 1;
  const fade = clip.fade ?? 0;
  if (fade <= 0) return volume;
  const into = seconds - clip.timing.startTime;
  const left = endOf(clip.timing) - seconds;
  return volume * Math.max(0, Math.min(1, into / fade, left / fade));
}
