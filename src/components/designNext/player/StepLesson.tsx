import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { VisualStepPlayer, StepsDrawer, buildStepRows, type VisualSpec } from '@engine/visualStepPlayer';
import { useTranslation, PLAYER_TEXT } from '@i18n';
import { readPref, writePref } from '@core/shared/prefs';
import { STORAGE_KEYS } from '@core/shared/storageKeys';
import { readVisits, recordPosition } from '@core/shared/visitHistory';
import { Banner } from '../ui/Banner';
import { resumeStep } from './resumeStep';
import { Button } from '../ui/Button';
import styles from './PlayerWithDrawer.module.css';

interface PlayerWithDrawerProps {
  spec: VisualSpec;
  courseId: string;
  topicId: string;
  controlsLeading?: ReactNode;
}

const readOpen = (): boolean => readPref(STORAGE_KEYS.stepsDrawerOpen) !== 'false';

/** The course player with a steps drawer. The player stays the source of truth for the step; the drawer only seeks. */
export default function StepLesson({ spec, courseId, topicId, controlsLeading }: PlayerWithDrawerProps) {
  const { val } = useTranslation();
  const [stepIndex, setStepIndex] = useState(0);
  // The step saved on the last visit is offered once, when the lecture opens.
  const [offer, setOffer] = useState<number | null>(() => resumeStep(readVisits().find((v) => v.courseId === courseId && v.topicId === topicId)?.position, spec.steps.length));
  const [open, setOpen] = useState(readOpen);
  const rows = useMemo(() => buildStepRows(spec), [spec]);
  const total = spec.steps.length;

  // Every move is remembered on the visit, so the lobby and the course page can say where you stopped.
  const go = useCallback(
    (index: number) => {
      setStepIndex(index);
      recordPosition(courseId, topicId, { kind: 'step', index, total });
    },
    [courseId, topicId, total],
  );

  const toggle = useCallback(() => {
    setOpen((was) => {
      writePref(STORAGE_KEYS.stepsDrawerOpen, String(!was));
      return !was;
    });
  }, []);

  const leading = (
    <>
      {controlsLeading}
      <Button onClick={toggle} aria-pressed={open}>
        {val(open ? PLAYER_TEXT.stepsHide : PLAYER_TEXT.stepsShow)}
      </Button>
    </>
  );

  return (
    <div className={styles.row}>
      <div className={styles.player}>
        {offer !== null && (
          <Banner
            tone="info"
            actions={
              <>
                <Button onClick={() => { go(offer); setOffer(null); }}>{val(PLAYER_TEXT.resume)}</Button>
                <Button onClick={() => setOffer(null)}>{val(PLAYER_TEXT.startOver)}</Button>
              </>
            }
          >
            {val(PLAYER_TEXT.resumeAt).replace('{n}', String(offer + 1))}
          </Banner>
        )}
        <VisualStepPlayer spec={spec} stepIndex={stepIndex} onStepChange={go} controlsLeading={leading} />
      </div>
      {open && (
        <StepsDrawer
          rows={rows}
          currentIndex={stepIndex}
          onSeek={go}
          labels={{ title: val(PLAYER_TEXT.stepsTitle), why: val(PLAYER_TEXT.why) }}
        />
      )}
    </div>
  );
}
