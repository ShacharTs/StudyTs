/** Where Studio music and recordings live: data/_studio-audio/<content hash>.<ext>, shared by every lesson that uses them. */
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import { DATA_ROOT } from '../runtime/appPaths.js';

export const STUDIO_AUDIO_DIR = path.resolve(DATA_ROOT, 'data', '_studio-audio');
export const STUDIO_AUDIO_FILE = /^[a-f0-9]{24}\.(mp3|wav|ogg|m4a|aac|flac)$/;
const SRC_PREFIX = '/api/studio-audio/';

// The sound files a Studio lesson's audio track points at.
export function studioAudioNamesOf(model: unknown): string[] {
  const audio = (model as { audio?: unknown } | null)?.audio;
  if (!Array.isArray(audio)) return [];
  return audio
    .map((clip) => (clip as { src?: unknown } | null)?.src)
    .filter((src): src is string => typeof src === 'string' && src.startsWith(SRC_PREFIX))
    .map((src) => src.slice(SRC_PREFIX.length))
    .filter((name) => STUDIO_AUDIO_FILE.test(name));
}

/** The bytes of every sound file the given lesson models use; a file missing on disk is left out. */
export function readStudioAudio(models: unknown[], dir = STUDIO_AUDIO_DIR): { name: string; content: Uint8Array }[] {
  const names = [...new Set(models.flatMap(studioAudioNamesOf))];
  return names
    .filter((name) => fs.existsSync(path.join(dir, name)))
    .map((name) => ({ name, content: new Uint8Array(fs.readFileSync(path.join(dir, name))) }));
}

// The name is the first 24 hex digits of the file's SHA-256, as the upload route names it.
const isNamedByContent = (file: { name: string; content: Uint8Array }): boolean =>
  STUDIO_AUDIO_FILE.test(file.name) && createHash('sha256').update(file.content).digest('hex').slice(0, 24) === file.name.split('.')[0];

/** Adds sound files from an imported course. Names are content hashes, so a file that is already there is the same file,
 *  and a file whose bytes do not match its name is refused. */
export function writeStudioAudio(files: { name: string; content: Uint8Array }[], dir = STUDIO_AUDIO_DIR): void {
  if (files.length === 0) return;
  fs.mkdirSync(dir, { recursive: true });
  for (const file of files) {
    const target = path.join(dir, file.name);
    if (isNamedByContent(file) && !fs.existsSync(target)) fs.writeFileSync(target, Buffer.from(file.content));
  }
}
