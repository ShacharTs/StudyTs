import { timerTone, type TimerTone } from './runnerModel';
import styles from './RunnerTimer.module.css';

interface RunnerTimerProps {
  secondsLeft: number;
  labels: { timeLeft: string; timeLow: string; timeCritical: string };
}

const formatTime = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

const MESSAGE: Record<TimerTone, 'timeLow' | 'timeCritical' | null> = { normal: null, warn: 'timeLow', critical: 'timeCritical' };

/** The exam clock. It changes colour under two minutes; the live region speaks only when the tone changes, never every second. */
export function RunnerTimer({ secondsLeft, labels }: RunnerTimerProps) {
  const tone = timerTone(secondsLeft);
  const key = MESSAGE[tone];
  return (
    <>
      <span className={`${styles.timer} ${tone === 'normal' ? '' : styles[tone]}`}>{`${labels.timeLeft} ${formatTime(secondsLeft)}`}</span>
      <span className={styles.announce} role="status">{key ? labels[key] : ''}</span>
    </>
  );
}
