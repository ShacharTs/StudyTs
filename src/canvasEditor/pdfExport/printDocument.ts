/**
 * Prints the current page. The browser opens its print dialog with a preview and "Save as PDF". The desktop app has no
 * such preview (Electron only shows the system dialog), so it makes the PDF itself and shows it in a preview window.
 */
export async function printDocument(title?: string): Promise<void> {
  const pdf = window.studytsDesktop?.pdf;
  if (!pdf) {
    window.print();
    return;
  }
  const result = await pdf.preview(title ?? document.title);
  if (!result.ok) throw new Error(result.error ?? 'The PDF could not be created');
}

/** True when printing goes through the desktop app, which has no afterprint event to wait for. */
export const printsInDesktopApp = (): boolean => Boolean(window.studytsDesktop?.pdf);
