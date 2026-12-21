import { useState } from 'react';
import { Button } from '../ui/Button';
import { QuestionDetail, type QuestionDetailProps } from '../../examStudio/bank/QuestionDetail';
import { QuestionEditor } from '../../examStudio/bank/QuestionEditor';
import { fill, isAiUnchecked, type QuestionDraft } from '../../examStudio/shared/studyModel';
import { Banner } from '../ui/Banner';
import type { UploadPicture } from '../../examStudio/drafts/pictures';
import styles from './RunnerTimer.module.css';

interface StudyDetailProps extends Omit<QuestionDetailProps, 'hideAiBox'> {
  editing: boolean;
  onSave: (draft: QuestionDraft) => void;
  onCancel: () => void;
  onUpload: UploadPicture;
}

/** The right pane: the open question. An unchecked AI answer is a banner on top, where the review decision starts. */
export function StudyDetail({ editing, onSave, onCancel, onUpload, ...detail }: StudyDetailProps) {
  const { labels, item, onAccept, onEdit, hideOptions } = detail;
  const { question } = item;
  const [revealedForId, setRevealedForId] = useState<string | null>(null);
  if (editing) return <QuestionEditor labels={labels} question={question} onSave={onSave} onCancel={onCancel} onUpload={onUpload} />;

  const revealed = Boolean(hideOptions) || revealedForId === question.id;
  const suggestion = Array.isArray(question.correctAnswer) ? question.correctAnswer.join(', ') : question.correctAnswer;
  const bannerTitle =
    question.type === 'multipleChoice'
      ? (revealed ? fill(labels.aiSuggests, { answer: suggestion ?? '' }) : labels.aiNotChecked)
      : labels.aiWroteIdeal;

  return (
    <div className={styles.pane}>
      {isAiUnchecked(question) && (
        <Banner
          tone="warning"
          actions={
            <>
              <Button size="sm" onClick={onAccept}>{labels.accept}</Button>
              <Button size="sm" onClick={onEdit}>{labels.change}</Button>
            </>
          }
        >
          <strong>{bannerTitle}</strong>{' '}
          <span className={styles.hint}>{labels.aiSuggestHint}</span>
        </Banner>
      )}
      <QuestionDetail
        {...detail}
        hideAiBox
        onRevealChange={(shown) => setRevealedForId(shown ? question.id : null)}
      />
    </div>
  );
}
