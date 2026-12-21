import '@engine/latex/katexEager';
import { cssVariables } from '@core/theme/cssVariables';
import { createElement, useState, useRef, useLayoutEffect, useEffect, type FormEvent, type KeyboardEvent } from 'react';
import type { MathfieldElement } from 'mathlive';
import { useMathlive } from './mathliveLoader';
import { useCanvasStore, setProp, removeObject, type SceneObject } from '@canvasStore';
import { renderLatex } from '@engine/latex';
import { useIsPagePreview } from '@canvasEditor/page/pagePreviewContext';
import { takeFormulaEditRequest } from './formulaEditRequest';
import { formulaBoxPatch } from './formulaSizing';
import { patchLayout } from '@canvasEditor/saving/sceneSaving';
import styles from './ObjectViews.module.css';

// Writes the shrink-wrapped box as a layout patch: no undo step and no save of its own.
// Reads the object fresh from the store: the caller's copy may already be stale after an earlier write.
function fitFormulaBox(id: string, el: HTMLElement): void {
  const current = useCanvasStore.getState().doc.objects[id];
  if (!current) return;
  const next = formulaBoxPatch(current, { w: el.offsetWidth, h: el.offsetHeight });
  if (next) patchLayout(id, next);
}

export function FormulaView({ obj }: { obj: SceneObject }) {
  const isPreview = useIsPagePreview();
  // A brand-new empty formula is the one just selected by the ribbon: it opens for typing at once.
  const selectedAlone = useCanvasStore((s) => s.selectedIds.length === 1 && s.selectedIds[0] === obj.id);
  const p = obj.props;
  const latex = (p.latex as string) ?? '';
  const display = (p.display as boolean) ?? false;
  const fontSize = (p.fontSize as number) ?? 16;
  const [editing, setEditing] = useState(() => !isPreview && (takeFormulaEditRequest(obj.id) || (selectedAlone && latex === '')));
  const mathRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<MathfieldElement | null>(null);
  const measuredKey = useRef<string | null>(null);
  const { id } = obj;
  // The math field exists once mathlive has loaded; until then the box keeps showing the formatted formula.
  const mathReady = useMathlive(editing);
  const fieldShown = editing && mathReady;

  // Keyed on the content only: the box follows latex, display and fontSize, never its own w/h writes.
  useLayoutEffect(() => {
    if (isPreview || editing || !mathRef.current) return;
    const key = `${latex}|${display}|${fontSize}`;
    if (key === measuredKey.current) return;
    measuredKey.current = key;
    fitFormulaBox(id, mathRef.current);
  }, [id, latex, display, fontSize, editing, isPreview]);

  // Entering edit mode hands the stored LaTeX to the math field once, silently, so typing is not echoed back as a second write.
  useEffect(() => {
    const field = fieldRef.current;
    if (!fieldShown || !field) return;
    if (field.getValue('latex') !== latex) field.setValue(latex, { silenceNotifications: true });
    field.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed the field only when edit mode opens
  }, [fieldShown]);

  const { html, error } = renderLatex(latex, display);

  // Each keystroke writes the LaTeX straight to the object: coalescing keeps one undo step per typing run.
  const onChange = (value: string) => setProp(id, 'latex', value, 'Edit formula');

  const finishEditing = () => {
    if (latex.trim() === '') {
      removeObject(id);
      return;
    }
    setEditing(false);
  };

  const onInput = (e: FormEvent<HTMLElement>) => {
    const field = e.currentTarget as MathfieldElement;
    onChange(field.getValue('latex'));
  };

  // Escape ends editing directly: the math field's focus is internal, so a blur() here would not reliably reach it.
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') finishEditing();
  };

  return (
    <div className={styles.formulaRoot} style={cssVariables({ '--fs': `${fontSize}px` })}>
      {fieldShown ? (
        createElement('math-field', {
          ref: fieldRef,
          'data-testid': 'formula-field',
          class: styles.formulaField,
          onInput,
          onBlur: finishEditing,
          onKeyDown,
        })
      ) : (
        <div
          ref={mathRef}
          data-testid="formula-math"
          onDoubleClick={() => setEditing(true)}
          className={`${styles.formulaMath} ${error ? styles.formulaErr : ''}`}
          dangerouslySetInnerHTML={{ __html: error ? `Invalid: ${latex}` : html }}
        />
      )}
    </div>
  );
}
