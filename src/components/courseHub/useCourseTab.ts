/** Which section of a course page is open. Courses always default to the syllabus unless ?tab=study is requested. */
import { useCallback, useEffect, useState } from 'react';
import { publishCourseTab, type CourseTab } from '@core/courseTabSignal';

const TAB_PARAM = 'tab';

let pendingTab: { courseId: string; tab: CourseTab } | null = null;

/** One-shot in-memory intent used when a lobby Study card explicitly opens a course's Study tab; never persisted. */
export function rememberCourseTab(courseId: string, tab: CourseTab): void {
  pendingTab = { courseId, tab };
}

function consumePending(courseId: string): CourseTab | null {
  if (!pendingTab || pendingTab.courseId !== courseId) return null;
  const next = pendingTab.tab;
  pendingTab = null;
  return next;
}

function readRequested(): string | null {
  return new URLSearchParams(window.location.search).get(TAB_PARAM);
}

function initialRequested(courseId: string): string | null {
  return readRequested() ?? consumePending(courseId);
}

// Study can be requested but hidden (flag off, no banks); then the syllabus is shown instead of an empty tab.
function resolveTab(requested: string | null, studyVisible: boolean): CourseTab {
  if (requested === 'study') return studyVisible ? 'study' : 'syllabus';
  return 'syllabus';
}

export interface UseCourseTab {
  tab: CourseTab;
  select: (next: CourseTab) => void;
}

export function useCourseTab(courseId: string, studyVisible: boolean): UseCourseTab {
  const [trackedCourse, setTrackedCourse] = useState(courseId);
  const [requested, setRequested] = useState<string | null>(() => initialRequested(courseId));

  if (trackedCourse !== courseId) {
    setTrackedCourse(courseId);
    setRequested(initialRequested(courseId));
  }

  // Back and forward change only the query. A history entry without ?tab is the syllabus.
  useEffect(() => {
    const onPopState = () => setRequested(readRequested() ?? 'syllabus');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const select = useCallback((next: CourseTab) => {
    const search = next === 'syllabus' ? '' : `?${TAB_PARAM}=${next}`;
    window.history.pushState(null, '', `${window.location.pathname}${search}`);
    setRequested(next);
  }, []);

  const tab = resolveTab(requested, studyVisible);
  // The rail's Exams icon follows the open tab; leaving the course page clears it.
  useEffect(() => {
    publishCourseTab(tab);
    return () => publishCourseTab(null);
  }, [tab]);

  return { tab, select };
}
