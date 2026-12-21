/** What the AI says about one open answer. It is a suggestion: only the grade the student picks is saved. */
import type { AttemptResult } from './reviewSchedule';

export interface AiGrade {
  // One entry per rubric point, in the rubric's order.
  points: { met: boolean; note: string }[];
  verdict: AttemptResult;
  feedback: string;
}
