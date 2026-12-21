import { useMemo } from 'react';
import { useTranslation } from '@i18n';
import type { CourseDefinitionAPI } from '../../../core/courseDataLoader';
import type { Visit } from '../../../core/shared/visitHistory';
import { buildResumeCards } from './resumeModel';
import { useUncheckedAiByCourse } from './attentionModel';
import { countOpened, type SyllabusProgress } from './syllabusModel';
import { CourseFacts, ResumeStrip } from './ResumeStrip';
import styles from '../ui/heroCard.module.css';

interface CourseAsideProps {
  course: CourseDefinitionAPI;
  visits: Visit[];
  progress: SyllabusProgress;
  /** Exam questions marked Redo or answered wrong in this course. */
  needsReview: number;
  onOpenTopic: (topicId: string) => void;
  /** Present only when the course has a Study tab to open. */
  onOpenStudy?: () => void;
}

/** Figma: Course Hub B "Aside" (360px). Resume cards from the visit history and exam banks, then the course facts. */
export function CourseAside({ course, visits, progress, needsReview, onOpenTopic, onOpenStudy }: CourseAsideProps) {
  const { resolveLocalized } = useTranslation();
  const attention = useUncheckedAiByCourse();
  const cards = useMemo(
    () => buildResumeCards(course, visits, attention[course.id] ?? 0, resolveLocalized),
    [course, visits, attention, resolveLocalized],
  );
  const weeks = Object.values(course.catalog ?? {});
  const lectureIds = weeks.flatMap((week) => (week.lectures ?? []).map((topic) => topic.id));

  return (
    <aside className={styles.aside}>
      <ResumeStrip cards={cards} onOpenTopic={onOpenTopic} onOpenStudy={onOpenStudy} />
      <CourseFacts
        facts={{
          lecturesOpened: countOpened(progress, lectureIds),
          lectures: lectureIds.length,
          weeks: weeks.length,
          needsReview,
          lastStudied: progress.lastStudied,
        }}
      />
    </aside>
  );
}
