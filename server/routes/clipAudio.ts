import path from 'path';
import { Router } from 'express';
import { STUDIO_AUDIO_DIR as AUDIO_DIR, STUDIO_AUDIO_FILE as FILE_NAME } from '../utils/clipAudioStore.js';
import { route } from '../utils/routeHandler.js';

// Existing lessons and course archives refer to the original audio URLs.
export const clipAudioRouter = Router();

const TYPES: Record<string, string> = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac' };

clipAudioRouter.get('/studio-audio/:file', route(async (req, res) => {
  const file = String(req.params.file);
  if (!FILE_NAME.test(file)) return void res.status(404).end();
  const extension = file.split('.').pop() ?? '';
  res.type(TYPES[extension] ?? 'application/octet-stream');
  res.sendFile(path.join(AUDIO_DIR, file), (error) => {
    if (error && !res.headersSent) res.status(404).end();
  });
}));
