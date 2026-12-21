import { useEffect } from 'react';
import type { VisualAudioSpec, ClipVisualSpec as VisualSpec } from '@core/types/visualSpec';
import { audioGainAt } from '@core/visualTimeline/audioClips';
import { getPlaybackMs, subscribePlaybackMs } from './lessonClock';

// Music and recordings play with the lesson clock: each clip sounds while the playhead is inside its window, from the
// matching point of its file, at its volume and fades. Pausing or seeking follows at once.

// How far the file may drift from the lesson clock before it is set back in step. A file takes a moment to start after
// play(); setting it back during that moment restarted the load every tick and the music stuttered and cut out.
const DRIFT_SECONDS = 0.4;
const HAVE_FUTURE_DATA = 3;

const running = (audio: HTMLAudioElement): boolean => !audio.paused && !audio.seeking && audio.readyState >= HAVE_FUTURE_DATA;

function follow(clip: VisualAudioSpec, audio: HTMLAudioElement, seconds: number): void {
  const inside = seconds >= clip.timing.startTime && seconds < clip.timing.startTime + clip.timing.duration;
  if (!inside) {
    if (!audio.paused) audio.pause();
    return;
  }
  const at = (clip.offset ?? 0) + seconds - clip.timing.startTime;
  audio.volume = Math.min(1, Math.max(0, audioGainAt(clip, seconds)));
  if (audio.paused) {
    audio.currentTime = at;
    void audio.play().catch(() => undefined);
  } else if (running(audio) && Math.abs(audio.currentTime - at) > DRIFT_SECONDS) audio.currentTime = at;
}

/** While the lesson plays, plays its audio clips in step with the playhead. */
export function useLessonAudio(spec: VisualSpec, playing: boolean): void {
  useEffect(() => {
    const clips = spec.audio ?? [];
    if (!playing || clips.length === 0 || typeof Audio === 'undefined') return undefined;
    const players = clips.map((clip) => {
      const audio = new Audio(clip.src);
      audio.preload = 'auto';
      return { clip, audio };
    });
    const tick = () => {
      const seconds = getPlaybackMs() / 1000;
      for (const { clip, audio } of players) follow(clip, audio, seconds);
    };
    tick();
    const unsubscribe = subscribePlaybackMs(tick);
    return () => {
      unsubscribe();
      for (const { audio } of players) {
        audio.pause();
        audio.src = '';
      }
    };
  }, [spec, playing]);
}

/** A sound file's length in seconds, read from the file itself; null when the browser cannot read it. */
export function audioFileDuration(src: string): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof Audio === 'undefined') return resolve(null);
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => resolve(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => resolve(null);
    audio.src = src;
  });
}
