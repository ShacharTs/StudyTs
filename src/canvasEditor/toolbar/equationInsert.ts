import { useCanvasStore, addObject, setProp } from '@canvasStore';
import { insertEquation } from '../page/body/insertEquation';
import { requestFormulaEdit } from '../objectViews/formulaEditRequest';

// The one selected object when it is a formula, else null.
function selectedFormula() {
  const s = useCanvasStore.getState();
  const selected = s.selectedIds.length === 1 ? s.doc.objects[s.selectedIds[0]] : undefined;
  return selected?.type === 'formula' ? selected : null;
}

// Appends the snippet to the selected formula's LaTeX; false when no formula is selected.
function appendToSelectedFormula(clean: string): boolean {
  const formula = selectedFormula();
  if (!formula) return false;
  const current = (formula.props.latex as string) ?? '';
  setProp(formula.id, 'latex', current ? `${current} ${clean}` : clean, 'Insert into formula');
  return true;
}

/** Adds to the selected formula, else into the page text at the caret, else as a new formula box. */
export function insertMath(snippet: string): void {
  if (!snippet) return;
  const clean = snippet.replace('$0', '').trim();
  const s = useCanvasStore.getState();
  if (appendToSelectedFormula(clean)) return;
  if (insertEquation(clean)) return;
  const obj = addObject('formula', { props: { latex: clean, display: false } });
  requestFormulaEdit(obj.id);
  s.select([obj.id]);
}

/** A new empty formula: into the page text at the caret, else as a box that opens for typing. */
export function insertFormula(): void {
  if (insertEquation('')) return;
  const obj = addObject('formula', { props: { latex: '', display: false, fontSize: 16 } });
  requestFormulaEdit(obj.id);
  useCanvasStore.getState().select([obj.id]);
}
