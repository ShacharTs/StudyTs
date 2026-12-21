import { CircleAlert, CirclePlay } from 'lucide-react';
import { useTranslation, HUB_TEXT, EXAM_STUDIO_TEXT } from '@i18n';
import { TopicKindIcon } from '../../ui/TopicKindIcon';
import { SectionHeader } from '../ui';
import type { LobbyResume } from './lobbyModel';
import type { ResumeCards } from './resumeModel';
import { fillText } from './fillText';
import { ResumeCard } from './ResumeCard';
import styles from './ResumeStrip.module.css';

interface ResumeStripProps {
  cards: ResumeCards;
  onOpenTopic: (topicId: string) => void;
  onOpenStudy?: () => void;
}

/** Figma: the course page aside's ResumeCards. What to pick up and what needs a look; renders nothing when empty. */
export function ResumeStrip({ cards, onOpenTopic, onOpenStudy }: ResumeStripProps) {
  const { val } = useTranslation();
  const { lecture, practice, attention } = cards;
  if (!lecture && !practice && attention === undefined) return null;

  const position = (resume: LobbyResume): string | null => {
    if (!resume.position) return null;
    const template = val((resume.position.kind === 'step' ? HUB_TEXT.lobbyStep : HUB_TEXT.lobbyPage) as never);
    return fillText(template, { n: resume.position.index + 1, total: resume.position.total ?? '?' });
  };

  return (
    <div className={styles.strip}>
      {lecture && (
        <ResumeCard label={val(HUB_TEXT.lobbyContinue)} title={lecture.title} detail={position(lecture)} glyph={<CirclePlay />} onClick={() => onOpenTopic(lecture.topicId)} />
      )}
      {practice && (
        <ResumeCard
          label={val(HUB_TEXT.resumeLastPractice)}
          title={practice.title}
          detail={position(practice)}
          glyph={<TopicKindIcon kind="canvas" decorative />}
          onClick={() => onOpenTopic(practice.topicId)}
        />
      )}
      {attention !== undefined && (
        <ResumeCard
          warn
          label={val(HUB_TEXT.lobbyStudyHeading)}
          title={fillText(val(EXAM_STUDIO_TEXT.studyStatusUnchecked), { count: attention })}
          glyph={<CircleAlert />}
          onClick={onOpenStudy}
        />
      )}
    </div>
  );
}

export interface CourseFactsData {
  lecturesOpened: number;
  lectures: number;
  weeks: number;
  /** Exam questions marked Redo or answered wrong; the row shows only above zero. */
  needsReview: number;
  lastStudied?: number;
}

/** Figma: SectionHeader "Course facts" over KeyValueRows. Only facts the app actually knows are listed. */
export function CourseFacts({ facts }: { facts: CourseFactsData }) {
  const { val, lang } = useTranslation();
  const rows: { label: string; value: string; warn?: boolean }[] = [
    { label: val(HUB_TEXT.factLecturesOpened), value: fillText(val(HUB_TEXT.factOfTotal), { n: facts.lecturesOpened, total: facts.lectures }) },
    { label: val(HUB_TEXT.factWeeks), value: String(facts.weeks) },
  ];
  if (facts.needsReview > 0) rows.push({ label: val(HUB_TEXT.factNeedsReview), value: String(facts.needsReview), warn: true });
  if (facts.lastStudied !== undefined) {
    const when = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(facts.lastStudied);
    rows.push({ label: val(HUB_TEXT.factLastStudied), value: when });
  }

  return (
    <section className={styles.facts}>
      <SectionHeader title={val(HUB_TEXT.courseFacts)} />
      <dl className={styles.list}>
        {rows.map((row) => (
          <div key={row.label} className={styles.row}>
            <dt className={styles.key}>{row.label}</dt>
            <dd className={`${styles.value} ${row.warn ? styles.warn : ''}`} dir="auto">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
