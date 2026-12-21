import { isStepSpec } from '@core/validation/visualSpec/visualSpecKind';
import { lazy, Suspense } from 'react';
import type { ClipVisualSpec } from '@core/types/visualSpec';
import { useCallback, useState, type ReactNode } from 'react';
import type { VisualSpec } from '@core/types/visualSpec';
import { useTranslation, PLAYER_TEXT } from '@i18n';
import { readVisits, recordPosition } from '@core/shared/visitHistory';
import { ClipLessonPlayer } from '@engine/visualClipPlayer';
import { narrationStartsMs } from '@engine/visualClipPlayer';
import { Banner } from '../ui/Banner';
import { resumeStep } from './resumeStep';
import { Button } from '@components/designNext/ui/Button';
import styles from './PlayerWithDrawer.module.css';

interface PlayerWithDrawerProps {
  spec: VisualSpec;
  courseId: string;
  topicId: string;
  controlsLeading?: ReactNode;
}

const StepLesson = lazy(() => import('./StepLesson'));

export function PlayerWithDrawer(props: PlayerWithDrawerProps) {
  const { spec } = props;
  if (isStepSpec(spec)) return <Suspense fallback={null}><StepLesson key={spec.id} {...props} spec={spec} /></Suspense>;
  return <ClipLesson key={spec.id} {...props} spec={spec} />;
}

/**
 * The course player. Narrations are the places a learner stops, so the saved position is a narration index and a
 * resume seeks to that narration's start.
 */
function ClipLesson({ spec, courseId, topicId, controlsLeading }: PlayerWithDrawerProps & { spec: ClipVisualSpec }) {
  const { val } = useTranslation();
  const total = spec.narrations.length;
  // The place saved on the last visit is offered once, when the lecture opens.
  const [offer, setOffer] = useState<number | null>(() => resumeStep(readVisits().find((v) => v.courseId === courseId && v.topicId === topicId)?.position, total));
  const [startMs, setStartMs] = useState(0);

  // Every move into another narration is remembered on the visit, so the lobby and the course page can say where you stopped.
  const remember = useCallback(
    (index: number) => {
      if (index >= 0) recordPosition(courseId, topicId, { kind: 'step', index, total });
    },
    [courseId, topicId, total],
  );

  const resume = (index: number) => {
    setStartMs(narrationStartsMs(spec)[index] ?? 0);
    setOffer(null);
  };

  return (
    <div className={styles.row}>
      <div className={styles.player}>
        {offer !== null && (
          <Banner
            tone="info"
            actions={
              <>
                <Button onClick={() => resume(offer)}>{val(PLAYER_TEXT.resume)}</Button>
                <Button onClick={() => setOffer(null)}>{val(PLAYER_TEXT.startOver)}</Button>
              </>
            }
          >
            {val(PLAYER_TEXT.resumeAt).replace('{n}', String(offer + 1))}
          </Banner>
        )}
        <ClipLessonPlayer spec={spec} startMs={startMs} onNarrationChange={remember} controlsLeading={controlsLeading} />
      </div>
    </div>
  );
}
