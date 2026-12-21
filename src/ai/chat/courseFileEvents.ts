import type { CourseFileRef } from '@core/shared/courseFiles';

const CHANGED = 'studyts:course-files-changed';
interface CourseFileChange {
  courseId: string;
  deleted?: CourseFileRef;
}

export function courseFilesChanged(change: CourseFileChange): void {
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: change }));
}

export function onCourseFilesChanged(handler: (change: CourseFileChange) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<CourseFileChange>).detail);
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}
