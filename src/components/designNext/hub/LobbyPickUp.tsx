import { BookOpen, ChevronRight, CircleAlert, CirclePlay } from 'lucide-react';
import { ResumeCard } from './ResumeCard';
import { useTranslation, HUB_TEXT, EXAM_STUDIO_TEXT } from '@i18n';
import { Button, GroupLabel, ProgressBar } from '../ui';
import { TopicKindIcon } from '../../ui/TopicKindIcon';
import { useTopicKindLabel } from '../../ui/topicKinds';
import { fillText, twoDigits } from './fillText';
import { positionProgress, type LobbyPickUpData as PickUp, type LobbyVisit } from './lobbyPickUpModel';
import styles from './LobbyPickUp.module.css';
import recentStyles from './RecentList.module.css';

interface LobbyPickUpProps {
  pickUp: PickUp;
  onOpenTopic: (courseId: string, topicId: string) => void;
  onOpenCourse: (courseId: string) => void;
  onOpenStudy: (courseId: string) => void;
}

// Figma: ContinueHero. The one topic you opened last, with the screen's single gradient action.
function ContinueHero({ visit, onResume, onOpenCourse }: { visit: LobbyVisit; onResume: () => void; onOpenCourse: () => void }) {
  const { val } = useTranslation();
  const kindLabel = useTopicKindLabel(visit.kind);
  const { position } = visit;
  const progress = positionProgress(position);
  const week = fillText(val(HUB_TEXT.lobbyWeekN), { n: visit.week });

  return (
    <section className={styles.hero} aria-label={val(HUB_TEXT.lobbyContinueHeading)}>
      {position?.total !== undefined && (
        <>
          <div className={styles.counter}>
            <span className={styles.counterValue}>{twoDigits(position.index + 1)}</span>
            <span className={styles.counterOf}>
              {fillText(val(position.kind === 'step' ? HUB_TEXT.lobbyOfSteps : HUB_TEXT.lobbyOfPages), { total: twoDigits(position.total) })}
            </span>
          </div>
          <span className={styles.rule} aria-hidden="true" />
        </>
      )}
      <div className={styles.body}>
        <GroupLabel>{val(HUB_TEXT.lobbyContinueHeading)}</GroupLabel>
        <h2 className={styles.title} dir="auto">{visit.title}</h2>
        <p className={styles.detail} dir="auto">{[visit.courseTitle, week, kindLabel].join(' · ')}</p>
        {progress !== undefined && <ProgressBar value={progress} />}
      </div>
      <div className={styles.actions}>
        <Button variant="accent" icon={CirclePlay} onClick={onResume}>{val(HUB_TEXT.lobbyResume)}</Button>
        <Button variant="ghost" size="sm" icon={BookOpen} onClick={onOpenCourse}>{val(HUB_TEXT.lobbyOpenCourse)}</Button>
      </div>
    </section>
  );
}

function positionLabel(visit: LobbyVisit, val: (v: never) => string): string | null {
  const { position } = visit;
  if (!position) return null;
  const template = val((position.kind === 'step' ? HUB_TEXT.lobbyStep : HUB_TEXT.lobbyPage) as never);
  return fillText(template, { n: position.index + 1, total: position.total ?? '?' });
}

/** The lobby's "pick up" band: the hero plus up to two cards. Renders nothing for a fresh install. */
export function LobbyPickUp({ pickUp, onOpenTopic, onOpenCourse, onOpenStudy }: LobbyPickUpProps) {
  const { val } = useTranslation();
  const { hero, practice, attention } = pickUp;
  if (!hero && !attention) return null;

  return (
    <div className={styles.band}>
      {hero && (
        <ContinueHero
          visit={hero}
          onResume={() => onOpenTopic(hero.courseId, hero.topicId)}
          onOpenCourse={() => onOpenCourse(hero.courseId)}
        />
      )}
      {(practice || attention) && (
        <div className={styles.side}>
          {practice && (
            <ResumeCard
              label={val(HUB_TEXT.resumeLastPractice)}
              title={practice.title}
              detail={[practice.courseTitle, positionLabel(practice, val as never)].filter(Boolean).join(' · ')}
              glyph={<TopicKindIcon kind={practice.kind} decorative />}
              onClick={() => onOpenTopic(practice.courseId, practice.topicId)}
            />
          )}
          {attention && (
            <ResumeCard
              warn
              label={val(HUB_TEXT.lobbyStudyHeading)}
              title={fillText(val(EXAM_STUDIO_TEXT.studyStatusUnchecked), { count: attention.count })}
              detail={[attention.courseTitle, val(HUB_TEXT.lobbyExamBank)].join(' · ')}
              glyph={<CircleAlert size={16} />}
              onClick={() => onOpenStudy(attention.courseId)}
            />
          )}
        </div>
      )}
    </div>
  );
}

interface RecentListProps {
  visits: LobbyVisit[];
  onOpenTopic: (courseId: string, topicId: string) => void;
}

/** Figma: ListCard (Inset) of RecentRow. Recently opened topics, newest first. */
export function RecentList({ visits, onOpenTopic }: RecentListProps) {
  const { val } = useTranslation();
  return (
    <ul className={recentStyles.list}>
      {visits.map((visit) => {
        const { position } = visit;
        const short = position && position.total !== undefined
          ? fillText(val(position.kind === 'step' ? HUB_TEXT.lobbyStepShort : HUB_TEXT.lobbyPageShort), { n: position.index + 1, total: position.total })
          : null;
        return (
          <li key={`${visit.courseId}/${visit.topicId}`}>
            <button type="button" className={recentStyles.row} onClick={() => onOpenTopic(visit.courseId, visit.topicId)}>
              <span className={recentStyles.kind}>
                <TopicKindIcon kind={visit.kind} size={14} />
              </span>
              <span className={recentStyles.text}>
                <span className={recentStyles.title} dir="auto">{visit.title}</span>
                <span className={recentStyles.hint} dir="auto">
                  {visit.courseTitle} · {fillText(val(HUB_TEXT.lobbyWeekN), { n: visit.week })}
                </span>
              </span>
              {short && <span className={recentStyles.position}>{short}</span>}
              <ChevronRight className={recentStyles.chevron} aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
