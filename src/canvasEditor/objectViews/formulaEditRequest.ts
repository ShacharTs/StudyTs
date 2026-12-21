// A formula created from a ribbon opens straight into typing. The request is one-shot: the view takes it on mount, so a later select never re-opens the field.
const pending = new Set<string>();

export function requestFormulaEdit(id: string): void {
  pending.add(id);
}

export function takeFormulaEditRequest(id: string): boolean {
  return pending.delete(id);
}
