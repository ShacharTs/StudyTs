/**
 * POST /api/speech { text, lang } — answers with a WAV of the line read aloud by the computer's own voice, for Studio
 * narration in the player and in MP4 export. 503 when this computer has no voice to use.
 */
import { Router } from 'express';
import { route } from '../utils/routeHandler.js';
import { SPEECH_MAX_CHARS, SpeechUnavailableError, synthesizeSpeech } from '../speech/synthesizeSpeech.js';

export const speechRouter = Router();

const LANG = /^[a-z]{2}$/;

const isSpeakable = (text: unknown): text is string => typeof text === 'string' && !!text.trim() && text.length <= SPEECH_MAX_CHARS;

speechRouter.post('/speech', route(async (req, res) => {
  const { text, lang } = (req.body ?? {}) as { text?: unknown; lang?: unknown };
  if (!isSpeakable(text)) return void res.status(400).json({ error: `text must be 1 to ${SPEECH_MAX_CHARS} characters` });
  const language = typeof lang === 'string' && LANG.test(lang) ? lang : 'en';
  try {
    const audio = await synthesizeSpeech(text, language);
    res.type('audio/wav').send(audio);
  } catch (error) {
    if (error instanceof SpeechUnavailableError) return void res.status(503).json({ error: error.message });
    throw error;
  }
}));
