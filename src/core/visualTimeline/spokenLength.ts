// How long the computer's voice takes to read a line. Measured on espeak-ng at the app's rate: about 2.8 English words
// a second and 1.8 Hebrew words, plus a short pause at every comma or full stop. A little slower is used so the
// Windows and macOS voices fit too. Clips sized with this end when the voice does, so a line is never cut and the
// next one never waits long.
const LATIN_WORDS_PER_SECOND = 2.6;
const HEBREW_WORDS_PER_SECOND = 1.8;
const PAUSE_PER_MARK = 0.3;
const BREATH_SECONDS = 0.4;
const SHORTEST_SECONDS = 2;

// A word that mixes letters and digits (q1, 2x) is read as two.
const wordsIn = (text: string): number => text.split(/\s+/).filter(Boolean).reduce((sum, word) => sum + (/[a-z]\d|\d[a-z]/i.test(word) ? 2 : 1), 0);

export function spokenSeconds(text: string): number {
  const rate = /[֐-׿]/.test(text) ? HEBREW_WORDS_PER_SECOND : LATIN_WORDS_PER_SECOND;
  const seconds = wordsIn(text) / rate + (text.match(/[.,:;!?]/g)?.length ?? 0) * PAUSE_PER_MARK + BREATH_SECONDS;
  return Math.max(SHORTEST_SECONDS, Math.ceil(seconds * 10) / 10);
}
