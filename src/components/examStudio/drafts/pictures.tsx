/** Pictures attached to a question or to its answer: choose a file, paste one into the text box, or draw one, and see it before saving. */
import { useState } from 'react';
import { ACCEPTED_PICTURES, type Pictures } from './usePictures';
import { Button } from '@components/designNext/ui/Button';
import { buttonClass } from '@components/designNext/ui/buttonClass';
import { QuestionContent } from '../shared/QuestionContent';
import { SketchPad } from './SketchPad';
import { useStudyText, type StudyTextKey } from '../shared/studyLabels';
import css from '../shared/session.module.css';

export type { Pictures, UploadPicture } from './usePictures';
export type PictureSide = 'question' | 'answer';

const TEXT: Record<PictureSide, { add: StudyTextKey; shown: StudyTextKey; remove: StudyTextKey; draw: StudyTextKey }> = {
  question: { add: 'pictureAddQuestion', shown: 'pictureQuestion', remove: 'pictureRemoveQuestion', draw: 'sketchOpenQuestion' },
  answer: { add: 'pictureAddAnswer', shown: 'pictureAnswer', remove: 'pictureRemoveAnswer', draw: 'sketchOpenAnswer' },
};

function pictureStatus({ busy, drawing }: Pictures): StudyTextKey {
  if (busy) return 'pictureUploading';
  return drawing ? 'sketchBlocks' : 'picturePasteHint';
}

export function PictureField({ side, pictures }: { side: PictureSide; pictures: Pictures }) {
  const t = useStudyText();
  const text = TEXT[side];
  const [sketching, setSketching] = useState(false);
  const status = pictureStatus(pictures);
  if (pictures.closed) return null;
  return (
    <div className={css.pictures}>
      {pictures.figures.map((figure, index) => (
        <figure key={index} className={css.thumb}>
          {figure.kind === 'image' && <img src={figure.src} alt={t(text.shown, { n: index + 1 })} />}
          <button type="button" className={css.ghost} aria-label={t(text.remove, { n: index + 1 })} onClick={() => pictures.remove(index)}>×</button>
        </figure>
      ))}
      <label className={buttonClass()}>
        {t(text.add)}
        <input
          type="file"
          className={css.srOnly}
          accept={ACCEPTED_PICTURES.join(',')}
          multiple
          aria-label={t(text.add)}
          onChange={(event) => {
            pictures.add(event.target.files ?? []);
            event.target.value = '';
          }}
        />
      </label>
      <Button aria-expanded={sketching} disabled={sketching} onClick={() => setSketching(true)}>{t(text.draw)}</Button>
      <span className={css.muted} role="status">{t(status)}</span>
      {pictures.failed && <span className={css.errorText}>{t('pictureFailed')}</span>}
      {sketching && <SketchPad busy={pictures.busy} onAdd={pictures.addOne} onClose={() => setSketching(false)} onUnsaved={pictures.setDrawing} />}
    </div>
  );
}

// How the text will look, with its math and code, while it is still being typed. Nothing is drawn for an empty box.
export function Preview({ label, text }: { label: string; text: string }) {
  const t = useStudyText();
  if (!text.trim()) return null;
  return (
    <section className={css.livePreview} aria-label={label}>
      <span className={css.label}>{label}</span>
      <QuestionContent text={text} labels={{ code: t('studyContentCode'), figure: t('studyContentFigure') }} />
    </section>
  );
}
