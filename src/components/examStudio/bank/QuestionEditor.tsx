/** One editor for the question text and its key: Markdown textarea with a live preview, and a correct-answer select for multiple choice. */
import { useId, useState } from 'react';
import type { ExamBankQuestion } from '@core/shared/examBank';
import { Button } from '@components/designNext/ui/Button';
import { QuestionContent } from '../shared/QuestionContent';
import type { QuestionDraft } from '../shared/studyModel';
import { useStudyText, type StudyLabels } from '../shared/studyLabels';
import { PictureField, Preview } from '../drafts/pictures';
import { usePictures, type Pictures, type UploadPicture } from '../drafts/usePictures';
import css from '../StudyTab.module.css';

export interface QuestionEditorProps {
  labels: StudyLabels;
  question: ExamBankQuestion;
  onSave: (draft: QuestionDraft) => void;
  onCancel: () => void;
  // Left out where pictures cannot be added, as on a draft.
  onUpload?: UploadPicture;
}


// The model answer of an open question, with a live preview.
function ModelAnswerField({ value, onChange, onPaste }: { value: string; onChange: (next: string) => void; onPaste: Pictures['onPaste'] }) {
  const t = useStudyText();
  return (
    <>
      <label className={css.label}>
        {t('runModelAnswer')}
        <textarea className={css.textarea} dir="auto" value={value} onChange={(event) => onChange(event.target.value)} onPaste={onPaste} />
      </label>
      <Preview label={t('addPreviewAnswer')} text={value} />
    </>
  );
}

// The correct letter of a multiple-choice question.
function KeyField({ letters, value, onChange, labels }: { letters: string[]; value: string; onChange: (next: string) => void; labels: StudyLabels }) {
  const keyId = useId();
  return (
    <div className={css.foot}>
      <label className={css.label} htmlFor={keyId}>{labels.correctAnswer}</label>
      <select id={keyId} className={css.select} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{labels.noneYet}</option>
        {letters.map((letter) => (
          <option key={letter} value={letter}>{letter}</option>
        ))}
      </select>
    </div>
  );
}

// What Save hands back. A session only shows an answer that has a model answer, so a picture on its own gets the same words as when adding.
function draftOf(question: ExamBankQuestion, fields: { text: string; key: string; idealAnswer: string }, figures: QuestionDraft['figures'], answerFigures: QuestionDraft['answerFigures'], pictureAnswer: string): QuestionDraft {
  const ideal = fields.idealAnswer.trim() || (answerFigures && answerFigures.length > 0 ? pictureAnswer : '');
  return {
    text: fields.text,
    correctAnswer: fields.key === '' ? null : fields.key,
    ...(question.type === 'openEnded' ? { idealAnswer: ideal } : {}),
    figures,
    answerFigures,
  };
}

// The pictures of the question and of its answer, each with its own upload state.
function useQuestionPictures(question: ExamBankQuestion, onUpload: UploadPicture | undefined) {
  const questionPictures = usePictures(onUpload, question.figures ?? []);
  const answerPictures = usePictures(onUpload, question.answerFigures ?? []);
  return { questionPictures, answerPictures };
}

const singleKeyOf = (question: ExamBankQuestion): string => (typeof question.correctAnswer === 'string' ? question.correctAnswer : '');

export function QuestionEditor({ labels, question, onSave, onCancel, onUpload }: QuestionEditorProps) {
  const t = useStudyText();
  const [idealAnswer, setIdealAnswer] = useState(question.solution?.idealAnswer ?? '');
  const { questionPictures, answerPictures } = useQuestionPictures(question, onUpload);
  const textId = useId();
  const [text, setText] = useState(question.text);
  // A multi-select key cannot be shown in the single-letter select; it starts empty and counts as unchanged until a letter is picked.
  const [key, setKey] = useState(singleKeyOf(question));
  const letters = Object.keys(question.options ?? {});
  const contentLabels = { code: labels.contentCode, figure: labels.contentFigure };

  return (
    <div className={css.detail}>
      <div className={css.editor}>
        <div>
          <label className={css.label} htmlFor={textId}>{labels.editorQuestion}</label>
          <textarea id={textId} className={css.textarea} value={text} onChange={(event) => setText(event.target.value)} onPaste={questionPictures.onPaste} />
        </div>
        <div>
          <span className={css.label}>{labels.editorPreview}</span>
          <div className={css.previewBox}>
            <QuestionContent text={text} labels={contentLabels} />
          </div>
        </div>
      </div>
      <PictureField side="question" pictures={questionPictures} />
      {question.type === 'openEnded' && <ModelAnswerField value={idealAnswer} onChange={setIdealAnswer} onPaste={answerPictures.onPaste} />}
      <PictureField side="answer" pictures={answerPictures} />
      {question.type === 'multipleChoice' && <KeyField letters={letters} value={key} onChange={setKey} labels={labels} />}
      <div className={css.foot}>
        <Button variant="accent" disabled={questionPictures.blocksSaving || answerPictures.blocksSaving} onClick={() => onSave(draftOf(question, { text, key, idealAnswer }, questionPictures.figures, answerPictures.figures, t('addAnswerIsPicture')))}>
          {labels.save}
        </Button>
        <Button onClick={onCancel}>{labels.cancel}</Button>
      </div>
    </div>
  );
}
