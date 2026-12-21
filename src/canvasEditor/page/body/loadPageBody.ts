// TipTap and ProseMirror (~900 kB) live in the PageBody chunk, loaded on first use. Print and PDF export
// await this before rendering, so they never copy a page with the empty placeholder.
let pending: Promise<typeof import('./PageBody')> | null = null;

export function loadPageBody(): Promise<typeof import('./PageBody')> {
  pending ??= import('./PageBody').catch((error: unknown) => {
    // A failed chunk load may succeed later, so the next call tries again.
    pending = null;
    throw error;
  });
  return pending;
}
