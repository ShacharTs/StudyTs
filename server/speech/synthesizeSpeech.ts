/**
 * Turns a narration line into spoken audio (a WAV file) with the voice the operating system already has: Windows speech
 * (System.Speech), macOS `say`, or espeak-ng on Linux. Nothing is downloaded and no AI service is called.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export const SPEECH_MAX_CHARS = 600;
const SPEAK_TIMEOUT_MS = 30_000;
const CACHE_ENTRIES = 64;

export class SpeechUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpeechUnavailableError';
  }
}

// The text reaches PowerShell through an environment variable, never through the command line, so nothing in it runs.
const WINDOWS_SCRIPT = [
  'Add-Type -AssemblyName System.Speech',
  '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
  '$all = $s.GetInstalledVoices() | Where-Object { $_.Enabled }',
  '$lang = $all | Where-Object { $_.VoiceInfo.Culture.Name -like ($env:STUDYTS_SPEECH_LANG + "*") }',
  '$v = @($lang | Where-Object { $_.VoiceInfo.Gender -eq "Female" }) + @($lang) | Select-Object -First 1',
  'if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }',
  '$s.Rate = -1',
  '$s.SetOutputToWaveFile($env:STUDYTS_SPEECH_OUT)',
  '$s.Speak($env:STUDYTS_SPEECH_TEXT)',
  '$s.Dispose()',
].join('; ');

// A female voice reads the narration (Shachar's pick, 2026-12-11), a little slower than the default so it is easy to
// follow. macOS voices for each language; Windows picks the first female voice of the language and falls back to any.
const MAC_VOICES: Record<string, string> = { he: 'Carmit', en: 'Samantha' };
// espeak-ng's female variant.
const ESPEAK_FEMALE = '+f3';

interface SpeechCommand {
  file: string;
  args: string[];
  env?: Record<string, string>;
}

export function speechCommand(platform: NodeJS.Platform, text: string, lang: string, out: string): SpeechCommand {
  if (platform === 'win32') {
    return {
      file: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_SCRIPT],
      env: { STUDYTS_SPEECH_TEXT: text, STUDYTS_SPEECH_LANG: lang, STUDYTS_SPEECH_OUT: out },
    };
  }
  if (platform === 'darwin') {
    const voice = MAC_VOICES[lang];
    return { file: 'say', args: [...(voice ? ['-v', voice] : []), '-r', '170', '-o', out, '--file-format=WAVE', '--data-format=LEI16@22050', '--', text] };
  }
  return { file: 'espeak-ng', args: ['-v', `${lang}${ESPEAK_FEMALE}`, '-s', '150', '-w', out, '--', text] };
}

function run(command: SpeechCommand): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(command.file, command.args, { timeout: SPEAK_TIMEOUT_MS, windowsHide: true, env: { ...process.env, ...command.env } }, (error) => {
      if (!error) return resolve();
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
      reject(new SpeechUnavailableError(missing ? `No speech voice on this computer (${command.file} not found).` : `Speech failed: ${error.message}`));
    });
  });
}

const cache = new Map<string, Buffer>();

function remember(key: string, audio: Buffer): void {
  cache.set(key, audio);
  if (cache.size > CACHE_ENTRIES) cache.delete(cache.keys().next().value as string);
}

export async function synthesizeSpeech(text: string, lang: string, platform: NodeJS.Platform = process.platform): Promise<Buffer> {
  const line = text.trim().slice(0, SPEECH_MAX_CHARS);
  const key = createHash('sha1').update(`${lang}\n${line}`).digest('hex');
  const known = cache.get(key);
  if (known) return known;
  const folder = await mkdtemp(join(tmpdir(), 'studyts-speech-'));
  try {
    const out = join(folder, 'line.wav');
    await run(speechCommand(platform, line, lang, out));
    const audio = await readFile(out);
    remember(key, audio);
    return audio;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
