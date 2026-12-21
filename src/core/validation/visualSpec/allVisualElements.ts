import type { VisualElementSpec } from '../../types/visualSpec';

export const STAGE_TARGET_IDS: ReadonlySet<string> = new Set(['stage', 'svg']);

export function flattenVisualElements(elements: readonly VisualElementSpec[]): VisualElementSpec[] {
  const out: VisualElementSpec[] = [];
  const visit = (list: readonly VisualElementSpec[]) => {
    for (const element of list) {
      out.push(element);
      if (element.children?.length) visit(element.children);
    }
  };
  visit(elements);
  return out;
}
