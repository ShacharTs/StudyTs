/** Writes to the desktop clipboard or uses the browser's selection-based copy fallback. */
export async function copyText(text: string): Promise<void> {
  const desktop = window.studytsDesktop?.copyText;
  try {
    if (desktop) {
      await desktop(text);
      return;
    }
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Some browser contexts deny the Clipboard API but allow copy from an active selection.
  }

  const active = document.activeElement;
  const input = document.createElement('textarea');
  input.value = text;
  input.readOnly = true;
  input.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none';
  document.body.append(input);
  try {
    input.select();
    if (!document.execCommand('copy')) throw new Error('Clipboard copy was rejected');
  } finally {
    input.remove();
    if (active instanceof HTMLElement) active.focus({ preventScroll: true });
  }
}
