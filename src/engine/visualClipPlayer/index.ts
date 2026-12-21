// The public entry of the clip lesson player. Import from here, not from the files below.
export { ClipLessonPlayer } from './ClipLessonPlayer';
export { ClipPlayer } from './ClipPlayer';
export { drawElement } from './drawElement';
export { writeElementValues } from './clipTimeline';
export { lessonLengthMs, narrationStartsMs, nextNarrationMs, previousNarrationMs, narrationIndexAt } from './narrationSkip';
export { getPlaybackMs, setPlaybackMs, subscribePlaybackMs } from './lessonClock';
export { startPlayback } from './playbackLoop';
export { playerCommandFor, useKeyCommands, isButtonTarget, isForeignKey, type KeyLike } from './playerShortcuts';
export { useNarrationVoice, speaksNarration, fetchNarrationAudio, narrationLang } from './narrationVoice';
export { useLessonAudio, audioFileDuration } from './lessonAudio';
