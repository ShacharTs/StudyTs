export const TIMER_WARN_SECONDS = 120;
// ponytail: 30 s is a placeholder for the red state; the blueprint only says "orange/red under 2 minutes" (decision D-H).
export const TIMER_CRITICAL_SECONDS = 30;

export type TimerTone = 'normal' | 'warn' | 'critical';

/** Pure. Orange under two minutes, red in the last stretch. */
export function timerTone(secondsLeft: number): TimerTone {
  if (secondsLeft <= TIMER_CRITICAL_SECONDS) return 'critical';
  if (secondsLeft < TIMER_WARN_SECONDS) return 'warn';
  return 'normal';
}
