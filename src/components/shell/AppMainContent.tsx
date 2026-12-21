/**
 * The main-panel content switch: loading/error states, hub/dashboard lazy
 * routes, and the topic content view (canvas, visual step player, or the empty create-a-visual screen).
 */
import { lazy, Suspense, useMemo, type ReactNode } from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import { Latex } from '@engine/latex';
import { PageLoading } from '@engine/ui';
import { useTranslation, PLAYER_TEXT } from '@i18n';
import { renderTopicView } from './topicViews';
import { TopicContent } from '../../core/courseDataLoader';
import { usePublishAppViewContext } from '../../ai/context/usePublishAppViewContext';
import styles from './AppMainContent.module.css';

const CourseHubLazy = lazy(() => import('../courseHub/CourseHub').then((m) => ({ default: m.CourseHub })));
const HomeDashboardLazy = lazy(() => import('../courseHub/HomeDashboard').then((m) => ({ default: m.HomeDashboard })));

interface AppMainContentProps {
  isLoading: boolean;
  hasError: boolean;
  activeTopicId: string;
  activeCourseId: string;
  topicContent: TopicContent | null;
  resolvedTopicTitle: string;
  networkErrText: string;
  loadingText: string;
  /** The lesson being loaded, so the wait says what it is waiting for. */
  loadingDetail?: string;
  loadingSlowText: string;
  loadingStalledText: string;
  /** Why the last load failed, with the request id the log also holds. */
  errorDetail?: string;
  errorDetailsLabel: string;
  tryAgainText: string;
  backToHubText: string;
  canvasErrText: string;
  /** The AI body for the right dock, passed through to the canvas view. */
  renderAiPanel?: () => ReactNode;
  retryLoad: () => void;
  setActiveCourseId: (courseId: string) => void;
  setActiveTopicId: (topicId: string) => void;
}

export function AppMainContent({
  isLoading,
  hasError,
  activeTopicId,
  activeCourseId,
  topicContent,
  resolvedTopicTitle,
  networkErrText,
  loadingText,
  loadingDetail,
  loadingSlowText,
  loadingStalledText,
  errorDetail,
  errorDetailsLabel,
  tryAgainText,
  backToHubText,
  canvasErrText,
  renderAiPanel,
  retryLoad,
  setActiveCourseId,
  setActiveTopicId,
}: AppMainContentProps) {
  const { val } = useTranslation();
  const onSelectCourse = (cId: string) => {
    setActiveCourseId(cId);
    setActiveTopicId('course-home');
  };
  const onOpenTopic = (cId: string, topicId: string) => {
    setActiveCourseId(cId);
    setActiveTopicId(topicId);
  };

  const fallbackContext = useMemo(() => {
    if (!activeCourseId) return { kind: 'hub' as const };
    if (activeTopicId === 'course-home' || !activeTopicId) {
      return { kind: 'courseHome' as const, courseId: activeCourseId };
    }
    return { kind: 'courseViewer' as const, courseId: activeCourseId, topicId: activeTopicId };
  }, [activeCourseId, activeTopicId]);

  usePublishAppViewContext(fallbackContext);

  if (isLoading) {
    return (
      <PageLoading
        label={loadingText}
        detail={loadingDetail}
        slowLabel={loadingSlowText}
        stalledLabel={loadingStalledText}
        retryLabel={tryAgainText}
        onRetry={retryLoad}
      />
    );
  }

  if (hasError) {
    return (
      <div className={styles.error}>
        <AlertTriangle size={32} className={styles.errorIcon} />
        <div>{networkErrText}</div>
        {errorDetail && <code className={styles.errorDetail} title={errorDetailsLabel}>{errorDetail}</code>}
        <div className={styles.errorActions}>
          <button
            onClick={retryLoad}
            className={styles.errorBtn}
          >
            <RefreshCw size={14} className={styles.btnIcon} /> {tryAgainText}
          </button>
          <button
            onClick={() => setActiveTopicId('course-home')}
            className={styles.errorBtn}
          >
            Course Syllabus
          </button>
          <button
            onClick={() => setActiveTopicId('home')}
            className={`${styles.errorBtn} ${styles.ghost}`}
          >
            {backToHubText}
          </button>
        </div>
      </div>
    );
  }

  if (activeTopicId === 'home') {
    return (
      <Suspense fallback={<PageLoading label={loadingText} />}>
        <CourseHubLazy onSelectCourse={onSelectCourse} onOpenTopic={onOpenTopic} />
      </Suspense>
    );
  }

  if (activeTopicId === 'course-home') {
    return (
      <Suspense fallback={<PageLoading label={loadingText} />}>
        <HomeDashboardLazy key={activeCourseId} onSelectTopic={(topId) => setActiveTopicId(topId)} courseId={activeCourseId} />
      </Suspense>
    );
  }

  if (!topicContent) {
    return (
      <Suspense fallback={<PageLoading label={loadingText} />}>
        <CourseHubLazy onSelectCourse={onSelectCourse} onOpenTopic={onOpenTopic} />
      </Suspense>
    );
  }

  const registeredView = renderTopicView(topicContent, {
    courseId: activeCourseId,
    topicId: activeTopicId,
    title: resolvedTopicTitle,
    retryLoad,
    canvasErrText,
    renderAiPanel,
    tryAgainText,
    loadingText,
  });
  if (registeredView !== null) return <>{registeredView}</>;

  return (
    <div className={styles.steps}>
      <div className={styles.stepsHeader}>
        <h1 className={styles.stepsTitle}>
          <Latex text={resolvedTopicTitle} />
        </h1>
      </div>
      <div className={styles.stepsBody}>
        <p>{val(PLAYER_TEXT.emptyPlayer)}</p>
      </div>
    </div>
  );
}
