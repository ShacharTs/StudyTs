import type { VisualSpec } from '@core/types/visualSpec';
import { ErrorBoundary } from './ErrorBoundary';
import { PlayerWithDrawer } from '../designNext/player/PlayerWithDrawer';
import { ExportMp4Button } from '../designNext/player/ExportMp4Button';
import styles from './AppMainContent.module.css';

interface VisualTopicBodyProps {
  courseId: string;
  topicId: string;
  spec: VisualSpec;
}

export function VisualTopicBody({ courseId, topicId, spec }: VisualTopicBodyProps) {
  return (
    <div className={styles.steps}>
      <div className={styles.stepsBody}>
        <ErrorBoundary fallbackTitle="Lesson player crashed — try reloading this lesson" retryLabel="Try Again">
          <PlayerWithDrawer spec={spec} courseId={courseId} topicId={topicId} controlsLeading={<ExportMp4Button spec={spec} topicId={topicId} />} />
        </ErrorBoundary>
      </div>
    </div>
  );
}
