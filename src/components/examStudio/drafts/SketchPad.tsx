/** A small drawing sheet (graphs, tapes, automata). The result is saved as a PNG picture, so it cannot be edited afterwards. */
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from '@components/designNext/ui/Button';
import seg from '../../designNext/ui/SegmentedControl.module.css';
import { extendStroke, paint, SHEET, toSheetPoint, type SketchTool, type Stroke } from './sketchModel';
import { useStudyText, type StudyTextKey } from '../shared/studyLabels';
import css from '../shared/session.module.css';

const TOOLS: ReadonlyArray<{ key: SketchTool; text: StudyTextKey }> = [
  { key: 'pen', text: 'sketchPen' }, { key: 'line', text: 'sketchLine' }, { key: 'eraser', text: 'sketchEraser' },
];

export interface SketchPadProps {
  // Resolves true once the picture is stored. On false the drawing stays on screen.
  onAdd: (file: File) => Promise<boolean>;
  onClose: () => void;
  // Told whether there are strokes that are not a picture yet.
  onUnsaved: (unsaved: boolean) => void;
  busy: boolean;
}

function useStrokes(onUnsaved: (unsaved: boolean) => void) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const report = useRef(onUnsaved);
  report.current = onUnsaved;
  const unsaved = strokes.length > 0;
  useEffect(() => {
    report.current(unsaved);
    return () => report.current(false);
  }, [unsaved]);
  return [strokes, setStrokes] as const;
}

export function SketchPad({ onAdd, onClose, onUnsaved, busy }: SketchPadProps) {
  const t = useStudyText();
  const sheet = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<SketchTool>('pen');
  const [strokes, setStrokes] = useStrokes(onUnsaved);
  const [asking, setAsking] = useState(false);
  // The pointer that is drawing, so a second finger cannot add to the same stroke.
  const drawing = useRef<number | null>(null);

  useEffect(() => {
    const context = sheet.current?.getContext('2d');
    if (context) paint(context, strokes);
  }, [strokes]);

  const pointOf = (event: PointerEvent<HTMLCanvasElement>) => toSheetPoint(event, event.currentTarget.getBoundingClientRect());

  const start = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button > 0 || drawing.current !== null) return;
    drawing.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const first = pointOf(event);
    setStrokes((current) => [...current, { tool, points: [first] }]);
    setAsking(false);
  };

  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    if (drawing.current !== event.pointerId) return;
    const next = pointOf(event);
    setStrokes((current) => [...current.slice(0, -1), extendStroke(current[current.length - 1], next)]);
  };

  const end = (event: PointerEvent<HTMLCanvasElement>) => {
    if (drawing.current === event.pointerId) drawing.current = null;
  };

  const add = () => {
    sheet.current?.toBlob((blob) => {
      if (!blob) return;
      void onAdd(new File([blob], 'drawing.png', { type: 'image/png' })).then((stored) => {
        if (stored) onClose();
      });
    }, 'image/png');
  };

  return (
    <div className={css.sketch}>
      <div className={css.row}>
        <div role="group" aria-label={t('sketchTools')} className={seg.seg}>
          {TOOLS.map(({ key, text }) => (
            <button key={key} type="button" className={seg.button} aria-pressed={tool === key} onClick={() => setTool(key)}>{t(text)}</button>
          ))}
        </div>
        <Button disabled={strokes.length === 0} onClick={() => setStrokes(strokes.slice(0, -1))}>{t('sketchUndo')}</Button>
        <Button disabled={strokes.length === 0} onClick={() => setStrokes([])}>{t('sketchClear')}</Button>
      </div>
      <canvas
        ref={sheet}
        className={css.sheet}
        width={SHEET.width}
        height={SHEET.height}
        role="img"
        aria-label={t('sketchSheet')}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      />
      {asking ? (
        <div className={css.row}>
          <Button variant="danger" onClick={onClose}>{t('sketchDiscard')}</Button>
          <Button onClick={() => setAsking(false)}>{t('sketchKeep')}</Button>
        </div>
      ) : (
        <div className={css.row}>
          <Button variant="primary" disabled={busy || strokes.length === 0} onClick={add}>{t('sketchAdd')}</Button>
          <Button onClick={() => (strokes.length > 0 ? setAsking(true) : onClose())}>{t('sketchClose')}</Button>
        </div>
      )}
    </div>
  );
}
