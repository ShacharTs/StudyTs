import { visualLectureGuide } from '../../../src/core/aiTools/visualLectureGuide.js';

export function visualLectureDescription(): string {
  return visualLectureGuide() + '\nPass title and optional description to list the lecture in the course in the same call.';
}
