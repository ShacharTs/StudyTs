import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ClipVisualSpec as VisualSpec } from '@core/types/visualSpec';
import { parseViewBox } from '@core/shared/stageSize';
import { validateVisualSpec } from '@core/validation/visualSpec/visualSpecValidation';
import { PLAYER_TEXT, useTranslation } from '@i18n';
import { ClipPlayer } from './ClipPlayer';
import { useNarrationVoice } from './narrationVoice';
import { useLessonAudio } from './lessonAudio';
import { getPlaybackMs, setPlaybackMs, subscribePlaybackMs } from './lessonClock';
import { startPlayback } from './playbackLoop';
import { usePlayerShortcuts } from './playerShortcuts';
import { LessonNotes } from './LessonNotes';
import { lessonLengthMs, narrationIndexAt, nextNarrationMs, previousNarrationMs } from './narrationSkip';
import styles from './ClipLessonPlayer.module.css';

// The lesson's time is clamped to the lesson, and the scrubber moves in steps of this many milliseconds.
const SCRUB_STEP_MS = 10;
// Within this distance of the end, Play starts again from the beginning instead of stopping at once.
const END_SLACK_MS = 1;

function isEmptySpec(spec: VisualSpec): boolean {
  return !spec.elements?.length && !spec.motions?.length && !spec.narrations?.length;
}

interface ClipLessonPlayerProps {
  spec: VisualSpec;
  /** Shown at the left of the transport rail; the course page puts its Edit button here. */
  controlsLeading?: ReactNode;
  /** Called when the playhead enters another narration; the index is the narration's place in time order. */
  onNarrationChange?: (index: number) => void;
  /** Where the lesson starts, for a player that resumes a saved position. */
  startMs?: number;
}

const formatSeconds = (ms: number, template: string): string => template.replace('{value}', (ms / 1000).toFixed(1));

// Plays one lesson on the lesson clock. Play, pause and the scrubber move through time; Previous and Next skip to the
// start of the neighbouring narration, so a learner can step through the explanation one line at a time.
export function ClipLessonPlayer({ spec, controlsLeading, onNarrationChange, startMs = 0 }: ClipLessonPlayerProps) {
  const { val } = useTranslation();
  const problems = useMemo(() => validateVisualSpec(spec), [spec]);
  const lengthMs = lessonLengthMs(spec);
  const [playing, setPlaying] = useState(false);
  // Until Play is pressed, a paused lesson at 0 shows its poster frame instead of the hidden fade-in start.
  const [played, setPlayed] = useState(false);
  const scrubberRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  // Only the narration index lives in state, so the lesson re-renders when the learner enters another line, not per frame.
  const [narration, setNarration] = useState(() => narrationIndexAt(spec, getPlaybackMs()));
  const seconds = val(PLAYER_TEXT.seconds);

  // A new lesson starts from its beginning, or from the saved position when the caller gives one.
  useEffect(() => {
    setPlaying(false);
    setPlayed(false);
    setPlaybackMs(Math.min(startMs, lengthMs));
  }, [spec, startMs, lengthMs]);

  useNarrationVoice(spec, playing);
  useLessonAudio(spec, playing);

  // The shared loop moves the clock while playing; it stops itself at the end of the lesson.
  useEffect(() => {
    if (!playing) return undefined;
    return startPlayback({ lengthMs, loop: false, onEnd: () => setPlaying(false) });
  }, [playing, lengthMs]);

  // The scrubber and the time readout follow the clock through refs.
  useEffect(() => {
    const sync = () => {
      const ms = getPlaybackMs();
      // Whole milliseconds: the clock accumulates float time, and the range input would otherwise show 500.0000000000002.
      if (scrubberRef.current) scrubberRef.current.value = String(Math.round(Math.min(ms, lengthMs)));
      if (timeRef.current) timeRef.current.textContent = `${formatSeconds(ms, seconds)} / ${formatSeconds(lengthMs, seconds)}`;
      setNarration(narrationIndexAt(spec, ms));
    };
    sync();
    return subscribePlaybackMs(sync);
  }, [spec, lengthMs, seconds]);

  const reportedNarration = useRef<number | null>(null);
  useEffect(() => {
    if (reportedNarration.current === narration) return;
    reportedNarration.current = narration;
    onNarrationChange?.(narration);
  }, [narration, onNarrationChange]);

  const seek = (ms: number) => setPlaybackMs(Math.max(0, Math.min(lengthMs, ms)));
  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (getPlaybackMs() >= lengthMs - END_SLACK_MS) setPlaybackMs(0);
    setPlayed(true);
    setPlaying(true);
  };
  const nextAt = nextNarrationMs(spec, getPlaybackMs());

  // Space plays and pauses; the arrows skip between narrations. The clock is read when the key is pressed.
  usePlayerShortcuts({
    togglePlay,
    previous: () => seek(previousNarrationMs(spec, getPlaybackMs())),
    next: () => {
      const at = nextNarrationMs(spec, getPlaybackMs());
      if (at !== null) seek(at);
    },
  }, true);

  // Older course catalogs may still contain an empty lesson.
  if (isEmptySpec(spec)) {
    return (
      <div className={styles.empty} role="status">
        <p>{val(PLAYER_TEXT.emptyPlayer)}</p>
        {controlsLeading && <div className={styles.emptyActions}>{controlsLeading}</div>}
      </div>
    );
  }

  if (problems.length > 0) {
    return (
      <div role="alert" className={styles.problems}>
        <strong>{val(PLAYER_TEXT.invalidSpec).replace('{id}', spec.id)}</strong>
        <ul>
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      </div>
    );
  }

  const { w, h } = parseViewBox(spec.viewBox);
  return (
    <div className={styles.player}>
      <div className={styles.stage} style={{ aspectRatio: `${w} / ${h}`, ['--stage-aspect' as string]: w / h }}>
        <ClipPlayer spec={spec} played={played} />
      </div>
      <div className={styles.rail}>
        {controlsLeading}
        <button type="button" className={styles.button} onClick={() => seek(previousNarrationMs(spec, getPlaybackMs()))}>
          {val(PLAYER_TEXT.previous)}
        </button>
        <button type="button" className={styles.button} onClick={togglePlay} aria-pressed={playing}>
          {val(playing ? PLAYER_TEXT.pause : PLAYER_TEXT.play)}
        </button>
        <button type="button" className={styles.button} disabled={nextAt === null} onClick={() => nextAt !== null && seek(nextAt)}>
          {val(PLAYER_TEXT.next)}
        </button>
        <input
          type="range"
          className={styles.scrubber}
          aria-label={val(PLAYER_TEXT.scrubber)}
          min={0}
          max={lengthMs}
          step={SCRUB_STEP_MS}
          ref={scrubberRef}
          defaultValue={Math.min(getPlaybackMs(), lengthMs)}
          onChange={(event) => {
            setPlaying(false);
            seek(Number(event.target.value));
          }}
        />
        <span className={styles.time} ref={timeRef} />
      </div>
      <LessonNotes spec={spec} current={narration} onJump={(ms) => { setPlaying(false); seek(ms); }} />
    </div>
  );
}
