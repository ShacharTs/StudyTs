import type { VisualAudioSpec, ClipVisualSpec as VisualSpec } from '@core/types/visualSpec';
import { fetchNarrationAudio, speaksNarration } from '../visualClipPlayer/narrationVoice';

// The MP4's sound: every spoken line's WAV at its start, and every music or recording clip in its window, on one track as
// long as the video. Null when the lesson is silent or this browser has no audio decoding; the video is then made without sound.
export const NARRATION_SAMPLE_RATE = 48000;
const CHANNELS = 1;

export async function narrationTrack(spec: VisualSpec, lengthSec: number): Promise<AudioBuffer | null> {
  const sounds = spec.audio ?? [];
  if ((!speaksNarration(spec) && sounds.length === 0) || typeof OfflineAudioContext === 'undefined' || lengthSec <= 0) return null;
  const mixer = new OfflineAudioContext(CHANNELS, Math.ceil(lengthSec * NARRATION_SAMPLE_RATE), NARRATION_SAMPLE_RATE);
  const placed = (await placeNarration(mixer, spec)) + (await placeSounds(mixer, sounds));
  return placed === 0 ? null : mixer.startRendering();
}

// Every spoken line at its start; answers how many could be placed.
async function placeNarration(mixer: OfflineAudioContext, spec: VisualSpec): Promise<number> {
  if (!speaksNarration(spec)) return 0;
  const lines = spec.narrations.filter((clip) => clip.text.trim() !== '');
  const blobs = await Promise.all(lines.map((clip) => fetchNarrationAudio(clip.text)));
  let placed = 0;
  for (const [index, blob] of blobs.entries()) {
    if (blob && (await place(mixer, blob, (source) => source.start(lines[index].timing.startTime)))) placed += 1;
  }
  return placed;
}

// Every music or recording clip in its window, from its point in the file.
async function placeSounds(mixer: OfflineAudioContext, sounds: readonly VisualAudioSpec[]): Promise<number> {
  let placed = 0;
  for (const clip of sounds) {
    const blob = await fetch(clip.src).then((response) => (response.ok ? response.blob() : null)).catch(() => null);
    if (blob && (await place(mixer, blob, (source) => source.start(clip.timing.startTime, clip.offset ?? 0, clip.timing.duration), clip))) placed += 1;
  }
  return placed;
}

// Decodes one file onto the track and starts it; a music clip goes through a gain that carries its volume and fades.
// A file that cannot be decoded stays silent and the rest still play.
async function place(mixer: OfflineAudioContext, blob: Blob, start: (source: AudioBufferSourceNode) => void, clip?: VisualAudioSpec): Promise<boolean> {
  try {
    const source = mixer.createBufferSource();
    source.buffer = await mixer.decodeAudioData(await blob.arrayBuffer());
    source.connect(clip ? gainFor(mixer, clip) : mixer.destination);
    start(source);
    return true;
  } catch {
    return false;
  }
}

function gainFor(mixer: OfflineAudioContext, clip: VisualAudioSpec): GainNode {
  const gain = mixer.createGain();
  const { startTime, duration } = clip.timing;
  const volume = clip.volume ?? 1;
  const fade = Math.min(clip.fade ?? 0, duration / 2);
  if (fade > 0) {
    gain.gain.setValueAtTime(0, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + fade);
    gain.gain.setValueAtTime(volume, startTime + duration - fade);
    gain.gain.linearRampToValueAtTime(0, startTime + duration);
  } else gain.gain.setValueAtTime(volume, 0);
  gain.connect(mixer.destination);
  return gain;
}
