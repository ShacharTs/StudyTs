import { useEffect } from 'react';
import type { VisualNarrationSpec, ClipVisualSpec as VisualSpec } from '@core/types/visualSpec';
import { lessonLengthOf } from '@core/visualTimeline/clipTime';
import { getPlaybackMs, subscribePlaybackMs } from './lessonClock';

// Narration read aloud with the computer's own voice. The server turns a line into a WAV once; the player plays it when
// the playhead enters that line, and the MP4 export mixes the same files into the video.

// A line entered this far after its start (a seek into the middle of it) stays silent rather than starting mid-sentence.
const LATE_START_MS = 600;

// Hebrew letters pick the Hebrew voice; anything else reads in English.
export const narrationLang = (text: string): string => (/[֐-׿]/.test(text) ? 'he' : 'en');

// A lesson speaks unless its author turned the voice off.
export const speaksNarration = (spec: VisualSpec): boolean => spec.voice !== false && spec.narrations.some((clip) => clip.text.trim() !== '');

const audioCache = new Map<string, Promise<Blob | null>>();

// The spoken line as WAV, or null when this computer has no voice (the lesson then plays silent, as before).
export function fetchNarrationAudio(text: string): Promise<Blob | null> {
  const line = text.trim();
  const known = audioCache.get(line);
  if (known) return known;
  const request = fetch('/api/speech', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: line, lang: narrationLang(line) }) })
    .then((response) => (response.ok ? response.blob() : null))
    .catch(() => null);
  audioCache.set(line, request);
  // A refused line is asked again next time: the voice may be installed by then.
  void request.then((blob) => {
    if (!blob) audioCache.delete(line);
  });
  return request;
}

// The narration the playhead is in: the latest that has started and not yet ended.
export function narrationAt(spec: VisualSpec, ms: number): VisualNarrationSpec | null {
  const seconds = ms / 1000;
  const started = spec.narrations.filter((clip) => clip.timing.startTime <= seconds + 0.001 && seconds < clip.timing.startTime + clip.timing.duration);
  return started.sort((a, b) => b.timing.startTime - a.timing.startTime)[0] ?? null;
}

// A jump of the playhead bigger than this between two ticks is a seek, not playback.
const SEEK_MS = 400;
// A jump back to the start from this close to the end is the lesson ending (or looping), not a seek.
const END_SLACK_MS = 250;

// The line being spoken, and the next one waiting for it to end. A line is never cut because its clip ended: speech often
// runs longer than the box drawn for it, and the voice stopped mid-sentence. Only a seek or a pause stops it.
interface Speaker {
  audio: HTMLAudioElement | null;
  url: string | null;
  current: string | null;
  waiting: VisualNarrationSpec | null;
  lastMs: number;
  // The lesson reached its end while a line was still being read: that line finishes.
  finishing: boolean;
}

// A line still finishing when the lesson reached its end; the next Play stops it.
let lingering: HTMLAudioElement | null = null;

function stop(speaker: Speaker): void {
  speaker.audio?.pause();
  if (speaker.url) URL.revokeObjectURL(speaker.url);
  speaker.audio = null;
  speaker.url = null;
  speaker.waiting = null;
}

const speaking = (speaker: Speaker): boolean => Boolean(speaker.audio && !speaker.audio.paused && !speaker.audio.ended);

async function speak(speaker: Speaker, clip: VisualNarrationSpec, offsetSec: number): Promise<void> {
  const blob = await fetchNarrationAudio(clip.text);
  // The playhead may have moved on while the line was being made.
  if (!blob || speaker.current !== clip.id) return;
  speaker.audio?.pause();
  if (speaker.url) URL.revokeObjectURL(speaker.url);
  speaker.url = URL.createObjectURL(blob);
  const audio = new Audio(speaker.url);
  speaker.audio = audio;
  speaker.finishing = false;
  audio.currentTime = Math.max(0, offsetSec);
  // The next line, if it started while this one was still talking, is read as soon as this one ends.
  audio.onended = () => {
    const next = speaker.waiting;
    speaker.waiting = null;
    if (next && speaker.audio === audio) {
      speaker.current = next.id;
      void speak(speaker, next, 0);
    }
  };
  void audio.play().catch(() => undefined);
}

const isNew = (speaker: Speaker, clip: VisualNarrationSpec): boolean => clip.id !== speaker.current && speaker.waiting?.id !== clip.id && clip.text.trim() !== '';

// The playhead entered a line: it is read now, or right after the line still being read.
function enter(speaker: Speaker, clip: VisualNarrationSpec, ms: number, seeked: boolean): void {
  const intoLine = ms - clip.timing.startTime * 1000;
  // A seek into the middle of a line stays silent rather than starting mid-sentence.
  if (seeked && intoLine > LATE_START_MS) return;
  if (speaking(speaker)) {
    speaker.waiting = clip;
    return;
  }
  speaker.current = clip.id;
  void speak(speaker, clip, seeked ? intoLine / 1000 : 0);
}

// While the lesson plays, reads each narration aloud as the playhead enters it. Pausing or seeking stops the voice.
export function useNarrationVoice(spec: VisualSpec, playing: boolean): void {
  useEffect(() => {
    if (!playing || !speaksNarration(spec) || typeof Audio === 'undefined' || typeof fetch === 'undefined') return undefined;
    lingering?.pause();
    lingering = null;
    spec.narrations.forEach((clip) => void fetchNarrationAudio(clip.text));
    const speaker: Speaker = { audio: null, url: null, current: null, waiting: null, lastMs: getPlaybackMs(), finishing: false };
    const endMs = lessonLengthOf(spec) * 1000;
    const follow = () => {
      const ms = getPlaybackMs();
      const ended = ms < speaker.lastMs && speaker.lastMs >= endMs - END_SLACK_MS;
      const seeked = !ended && (ms < speaker.lastMs || ms - speaker.lastMs > SEEK_MS);
      speaker.lastMs = ms;
      if (ended) {
        speaker.current = null;
        speaker.finishing = speaking(speaker);
      }
      if (seeked) {
        stop(speaker);
        speaker.current = null;
      }
      const clip = narrationAt(spec, ms);
      if (clip && isNew(speaker, clip)) enter(speaker, clip, ms, seeked);
    };
    speaker.lastMs = getPlaybackMs() - SEEK_MS - 1;
    follow();
    const unsubscribe = subscribePlaybackMs(follow);
    return () => {
      unsubscribe();
      const atEnd = speaker.finishing || getPlaybackMs() >= endMs - 50;
      speaker.current = null;
      // The lesson ran to its end: the last line finishes on its own. A pause or a new lesson stops it now.
      if (atEnd && speaking(speaker)) {
        lingering = speaker.audio;
        speaker.audio = null;
        speaker.url = null;
      }
      stop(speaker);
    };
  }, [spec, playing]);
}
