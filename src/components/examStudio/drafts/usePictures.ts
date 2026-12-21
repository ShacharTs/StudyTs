import { useState, type ClipboardEvent } from 'react';
import type { ExamFigure } from '@core/shared/examBank';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

export const ACCEPTED_PICTURES = ['image/png', 'image/jpeg', 'image/webp'];

export type UploadPicture = (file: File) => Promise<string>;

export interface Pictures {
  // Pictures cannot be added here, so the field is not shown.
  closed: boolean;
  figures: ExamFigure[];
  busy: boolean;
  // A drawing with strokes that is not a picture yet.
  drawing: boolean;
  setDrawing: (drawing: boolean) => void;
  // Saving now would leave out an upload or a drawing.
  blocksSaving: boolean;
  failed: boolean;
  add: (files: ArrayLike<File>) => void;
  // Resolves false when the picture could not be stored.
  addOne: (file: File) => Promise<boolean>;
  remove: (index: number) => void;
  reset: () => void;
  // Takes pictures out of a paste; pasted text is left to the text box.
  onPaste: (event: ClipboardEvent) => void;
}

export function usePictures(upload: UploadPicture | undefined, initial: ExamFigure[] = []): Pictures {
  const [figures, setFigures] = useState<ExamFigure[]>(initial);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(false);
  const [drawing, setDrawing] = useState(false);

  const addOne = (file: File) => {
    if (!upload) return Promise.resolve(false);
    setPending((count) => count + 1);
    setFailed(false);
    return upload(file)
      .then(
        (src) => {
          setFigures((current) => [...current, { kind: 'image', src }]);
          return true;
        },
        (error: unknown) => {
          examsLog.warn('Uploading a picture failed', undefined, error);
          setFailed(true);
          return false;
        },
      )
      .finally(() => setPending((count) => count - 1));
  };

  const add = (files: ArrayLike<File>) => {
    for (const file of Array.from(files).filter((entry) => ACCEPTED_PICTURES.includes(entry.type))) void addOne(file);
  };

  return {
    closed: !upload,
    figures,
    busy: pending > 0,
    drawing,
    setDrawing,
    blocksSaving: pending > 0 || drawing,
    failed,
    add,
    addOne,
    remove: (index) => setFigures((current) => current.filter((_, at) => at !== index)),
    reset: () => {
      setFigures(initial);
      setFailed(false);
    },
    onPaste: (event) => {
      const files = Array.from(event.clipboardData?.files ?? []).filter((file) => ACCEPTED_PICTURES.includes(file.type));
      if (!upload || files.length === 0) return;
      event.preventDefault();
      add(files);
    },
  };
}
