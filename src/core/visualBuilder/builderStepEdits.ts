import { UNTIMED, type ClipVisualSpec, type StepVisualSpec } from '../types/visualSpec';
import { moveElements as shift } from './builderEdits';

// Reuse the geometry and connector routing of the timed shape factories.
export function drawingOf(spec: StepVisualSpec): ClipVisualSpec {
  return { id: spec.id, viewBox: spec.viewBox, elements: spec.elements.map((el) => ({ ...el, timing: UNTIMED })), motions: [], narrations: [] };
}

export function withDrawing(spec: StepVisualSpec, drawing: ClipVisualSpec): StepVisualSpec {
  return { ...spec, elements: drawing.elements.map(({ timing: _timing, ...el }) => el) };
}

export function moveStepElements(spec: StepVisualSpec, ids: string[], dx: number, dy: number): StepVisualSpec {
  return withDrawing(spec, shift(drawingOf(spec), ids, dx, dy));
}
