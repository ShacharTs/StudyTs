/** Control rail for the next design: real icons, ticks that jump to their step, the same speed menu and fullscreen. */
import type { ReactNode } from 'react';
import { Maximize, Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import { PLAYER_TEXT, useTranslation } from '../../i18n';
import { STEP_PLAYER_RATES } from './useStepPlayerNav';
import { SpeedMenu } from './SpeedMenu';
import styles from './StepPlayerControlsNext.module.css';

interface StepPlayerControlsNextProps {
  currentIndex: number;
  totalSteps: number;
  isPlaying: boolean;
  rate: number;
  onReset: () => void;
  onPrev: () => void;
  onPlayToggle: () => void;
  onNext: () => void;
  onSelectRate: (rate: number) => void;
  onToggleFullscreen: () => void;
  /** Jump to a step; the ticks are buttons only when this is given. */
  onSeek: (index: number) => void;
  /** One title per step, used as the tick's name. */
  stepTitles?: string[];
  leading?: ReactNode;
}

const DENSE_STEPS = 8;
const fill = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce((text, [key, value]) => text.replace(`{${key}}`, String(value)), template);

export function StepPlayerControlsNext({
  currentIndex, totalSteps, isPlaying, rate, onReset, onPrev, onPlayToggle, onNext, onSelectRate, onToggleFullscreen, onSeek, stepTitles, leading,
}: StepPlayerControlsNextProps) {
  const { val } = useTranslation();
  const tickName = (index: number): string => {
    const title = stepTitles?.[index];
    return title ? fill(val(PLAYER_TEXT.stepTitled), { n: index + 1, title }) : fill(val(PLAYER_TEXT.stepN), { n: index + 1 });
  };
  const playLabel = val(isPlaying ? PLAYER_TEXT.pause : PLAYER_TEXT.play);

  return (
    <div className={styles.rail} dir="ltr" data-testid="step-control-rail">
      {leading && <div className={styles.leading}>{leading}</div>}
      <div className={styles.spacer} />

      <div className={styles.counterGroup}>
        <span className={styles.counter}>{`${String(currentIndex + 1).padStart(2, '0')} / ${String(totalSteps).padStart(2, '0')}`}</span>
        <div className={`${styles.ticks} ${totalSteps > DENSE_STEPS ? styles.dense : ''}`}>
          {Array.from({ length: totalSteps }, (_, index) => (
            <button
              key={index}
              type="button"
              className={`${styles.tick} ${currentIndex >= index ? styles.tickOn : ''}`}
              aria-label={tickName(index)}
              title={tickName(index)}
              aria-current={index === currentIndex ? 'step' : undefined}
              onClick={() => onSeek(index)}
            />
          ))}
        </div>
      </div>

      <div className={styles.transport}>
        <button type="button" className={styles.icon} onClick={onReset} aria-label={val(PLAYER_TEXT.reset)} title={val(PLAYER_TEXT.reset)}>
          <RotateCcw size={14} />
        </button>
        <button type="button" className={styles.icon} onClick={onPrev} disabled={currentIndex === 0} aria-label={val(PLAYER_TEXT.previous)} title={val(PLAYER_TEXT.previous)}>
          <SkipBack size={14} />
        </button>
        <button type="button" className={styles.play} onClick={onPlayToggle} aria-label={playLabel} title={playLabel}>
          {isPlaying ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button type="button" className={styles.icon} onClick={onNext} disabled={currentIndex === totalSteps - 1} aria-label={val(PLAYER_TEXT.next)} title={val(PLAYER_TEXT.next)}>
          <SkipForward size={14} />
        </button>
      </div>

      <div className={styles.spacer} />

      <div className={styles.extra}>
        <SpeedMenu rate={rate} rates={STEP_PLAYER_RATES} onSelect={onSelectRate} />
        <button type="button" className={styles.text} onClick={onToggleFullscreen}>
          <Maximize size={13} aria-hidden="true" /> {val(PLAYER_TEXT.fullscreen)}
        </button>
      </div>
    </div>
  );
}
