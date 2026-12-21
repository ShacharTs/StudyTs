// A text box created by the user opens straight into typing. One-shot like formulaEditRequest: the view takes it on mount.
const pending = new Set<string>();

export function requestTextEdit(id: string): void {
  pending.add(id);
}

export function takeTextEditRequest(id: string): boolean {
  return pending.delete(id);
}
