/**
 * The one table from topic content type to the view that opens it. AppMainContent asks renderTopicView();
 * a new topic path is one entry here, plus its kind in src/components/ui/topicKinds.ts.
 */
import { lazy, Suspense, type ReactNode } from 'react';
import { PageLoading } from '@engine/ui';
import { ErrorBoundary } from './ErrorBoundary';
import { FileTopicView } from './FileTopicView';
import type { TopicContent } from '../../core/courseDataLoader';
import styles from './AppMainContent.module.css';

// The canvas editor (mathlive, tiptap/prosemirror) and the lesson player (katex, animejs) are the heaviest
// views, so they load on first open instead of with the app shell.
const CanvasAppLazy = lazy(() => import('../../canvasEditor/CanvasApp').then((m) => ({ default: m.CanvasApp })));
const VisualTopicBodyLazy = lazy(() => import('./VisualTopicBody').then((m) => ({ default: m.VisualTopicBody })));

type ContentOf<K extends TopicContent['type']> = Extract<TopicContent, { type: K }>;

export interface TopicViewContext<K extends TopicContent['type']> {
  content: ContentOf<K>;
  courseId: string;
  topicId: string;
  title: string;
  retryLoad: () => void;
  canvasErrText: string;
  renderAiPanel?: () => ReactNode;
  tryAgainText: string;
  loadingText: string;
}

type TopicViewRender<K extends TopicContent['type']> = (ctx: TopicViewContext<K>) => ReactNode;

// Types with no entry here (steps today) fall through to the empty-topic view in AppMainContent.
const TOPIC_VIEWS: { [K in TopicContent['type']]?: TopicViewRender<K> } = {
  canvas: ({ content, canvasErrText, tryAgainText, renderAiPanel, loadingText }) => (
    <div className={styles.canvasHost}>
      <ErrorBoundary fallbackTitle={canvasErrText} retryLabel={tryAgainText}>
        <Suspense fallback={<PageLoading label={loadingText} />}>
          <CanvasAppLazy sceneId={content.id} renderAiPanel={renderAiPanel} />
        </Suspense>
      </ErrorBoundary>
    </div>
  ),
  file: ({ content, title }) => <FileTopicView title={title} attachments={content.attachments} />,
  visual: ({ content, courseId, topicId, loadingText }) => (
    <Suspense fallback={<PageLoading label={loadingText} />}>
      <VisualTopicBodyLazy key={`${courseId}/${topicId}`} courseId={courseId} topicId={topicId} spec={content.spec} />
    </Suspense>
  ),
};

/** The view for this topic's content, or null when its type has no view yet. */
export function renderTopicView(
  content: TopicContent,
  context: Omit<TopicViewContext<TopicContent['type']>, 'content'>
): ReactNode | null {
  // The table is keyed by the same union as TopicContent, so the entry always matches the content it is given.
  const render = TOPIC_VIEWS[content.type] as TopicViewRender<TopicContent['type']> | undefined;
  return render ? render({ ...context, content } as TopicViewContext<TopicContent['type']>) : null;
}
