/** The section open on the course page that is showing ('syllabus' or 'study'), or null when no course page is open. The rail lights Exams from it. */
import { useSyncExternalStore } from 'react';

export const COURSE_TABS = ['syllabus', 'study'] as const;
export type CourseTab = (typeof COURSE_TABS)[number];
export type OpenCourseTab = CourseTab | null;

let current: OpenCourseTab = null;
const listeners = new Set<() => void>();

export function publishCourseTab(tab: OpenCourseTab): void {
  if (tab === current) return;
  current = tab;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOpenCourseTab(): OpenCourseTab {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
