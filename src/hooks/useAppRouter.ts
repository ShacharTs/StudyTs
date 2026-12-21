// App Path Router & Navigation Hook.
// Handles path route parsing, browser history synchronization, and topic content loading.
// Automatically recovers from missing/deleted courses or topics by returning to the lobby or syllabus.

import { useState, useEffect } from 'react';
import { CourseDefinitionAPI, loadTopicContent, TopicContent } from '../core/courseDataLoader';
import { useCourseRegistry } from '../core/courseRegistry/CourseRegistryContext';
import { recordVisit } from '../core/shared/visitHistory';
import { ApiError } from '../core/apiClient';
import { areaLog } from '../core/logger';

type PathRoute = { view: 'hub' | 'course' | 'topic'; courseId: string; topicId: string };
const HUB_PATHS = new Set(['', 'lobby', 'home', 'hub']);

export function getPathRoute(registry: Record<string, CourseDefinitionAPI>): PathRoute {
  const path = window.location.pathname.replace(/^\/+/, '').replace(/\/+$/, '').trim();
  if (HUB_PATHS.has(path)) {
    return { view: 'hub', courseId: '', topicId: 'home' };
  }

  const parts = path.split('/');
  if (parts.length > 1) {
    return { view: 'topic', courseId: parts[0] || '', topicId: parts[1] || 'home' };
  }

  const single = parts[0];
  if (registry[single]) {
    return { view: 'course', courseId: single, topicId: 'course-home' };
  }
  return { view: 'course', courseId: single, topicId: 'course-home' };
}

type Registry = Record<string, CourseDefinitionAPI>;

// Where to go when the active course or topic is missing from the registry; null while valid.
function routeFallback(
  registry: Registry,
  isLoaded: boolean,
  courseId: string,
  topicId: string,
  isLoading: boolean
): { courseId?: string; topicId: string; replaceUrl?: boolean } | null {
  if (!isLoaded || isLoading || topicId === 'home') return null;

  if (!registry[courseId]) {
    return { courseId: '', topicId: 'home', replaceUrl: true };
  }

  if (topicId === 'course-home') return null;

  const catalog = registry[courseId]?.catalog;
  if (!catalog) return { topicId: 'course-home' };

  return hasTopic(catalog, topicId) ? null : { topicId: 'course-home' };
}

// True when any week of the catalog lists the topic as a lecture or a practice.
function hasTopic(catalog: NonNullable<Registry[string]['catalog']>, topicId: string): boolean {
  return Object.values(catalog).some((week) => [...(week.lectures || []), ...(week.practice || [])].some((t) => t.id === topicId));
}

const NOT_FOUND_MESSAGES = ['not found', '404', 'Failed to fetch dynamically imported module'];

function isNotFoundError(err: { status?: number; message?: string } | null | undefined): boolean {
  const message = err?.message ?? '';
  return err?.status === 404 || NOT_FOUND_MESSAGES.some((part) => message.includes(part));
}

function pushPath(path: string): void {
  if (window.location.pathname === path) return;
  window.history.pushState(null, '', path);
}

function replacePath(path: string): void {
  if (window.location.pathname === path) return;
  window.history.replaceState(null, '', path);
}

const routeLog = areaLog('router');

// What the user and the log see for a lesson that did not load: the reason, and the server's request id when it has one.
function describeLoadError(err: unknown): string {
  const requestId = err instanceof ApiError ? err.requestId : undefined;
  const reason = err instanceof DOMException && err.name === 'TimeoutError' ? 'Timed out waiting for the server' : err instanceof Error ? err.message : String(err);
  return requestId ? `${reason} (request ${requestId})` : reason;
}

export function useAppRouter() {
  const { registry, isLoaded } = useCourseRegistry();
  const initialRoute = getPathRoute(registry);
  const [activeCourseId, setActiveCourseId] = useState<string>(initialRoute.courseId);
  const [activeTopicId, setActiveTopicId] = useState<string>(initialRoute.topicId);
  const [topicContent, setTopicContent] = useState<TopicContent | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [errorDetail, setErrorDetail] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const handlePopState = () => {
      const route = getPathRoute(registry);
      setActiveCourseId(route.courseId);
      setActiveTopicId(route.topicId);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [registry]);

  // Synchronize router state with registry updates (fallback to lobby if course missing)
  useEffect(() => {
    const fix = routeFallback(registry, isLoaded, activeCourseId, activeTopicId, isLoading);
    if (!fix) return;
    if (fix.courseId !== undefined) setActiveCourseId(fix.courseId);
    setActiveTopicId(fix.topicId);
    if (fix.replaceUrl) replacePath('/lobby');
  }, [registry, isLoaded, activeCourseId, activeTopicId, isLoading]);

  useEffect(() => {
    let cancelled = false;

    if (activeTopicId === 'home') {
      pushPath('/lobby');
      setTopicContent(null);
      setIsLoading(false);
      setHasError(false);
      return;
    }

    if (activeTopicId === 'course-home') {
      if (activeCourseId) pushPath(`/${activeCourseId}`);
      setTopicContent(null);
      setIsLoading(false);
      setHasError(false);
      return;
    }

    pushPath(`/${activeCourseId}/${activeTopicId}`);
    setIsLoading(true);
    setHasError(false);

    loadTopicContent(activeTopicId, activeCourseId)
      .then((data) => {
        if (cancelled) return;
        setTopicContent(data);
        setIsLoading(false);
        setHasError(false);
        // Only a topic that really loaded counts as visited; the lobby uses this for its Continue line.
        recordVisit(activeCourseId, activeTopicId);
      })
      .catch((err) => {
        if (cancelled) return;
        if (isNotFoundError(err)) {
          if (registry[activeCourseId]) {
            setActiveTopicId('course-home');
          } else {
            setActiveCourseId('');
            setActiveTopicId('home');
            replacePath('/lobby');
          }
        } else {
          setHasError(true);
          setErrorDetail(describeLoadError(err));
          routeLog.error(`Lesson ${activeCourseId}/${activeTopicId} did not load`, undefined, err);
        }
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTopicId, activeCourseId, retryCount, registry]);

  const retryLoad = () => setRetryCount((n) => n + 1);

  return {
    activeCourseId,
    setActiveCourseId,
    activeTopicId,
    setActiveTopicId,
    topicContent,
    isLoading,
    hasError,
    errorDetail,
    retryLoad,
  };
}
