/** Text per page of a PDF. The extractor chunks by page, so it needs page boundaries that examPdf.ts flattens away. */

export async function readPdfPages(buffer: Buffer): Promise<string[]> {
  // Loaded on first use: pdfjs is large, and in the installer its optional canvas package is left out, so loading it
  // at server start would only log canvas warnings on every launch.
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loading = getDocument({ data: new Uint8Array(buffer), useSystemFonts: false });
  try {
    const document = await loading.promise;
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      // Same line-break rule as examPdf.ts, so the question boundaries survive per page.
      const lines = content.items.map((item) => ('str' in item ? `${item.str}${'hasEOL' in item && item.hasEOL ? '\n' : ''}` : ''));
      pages.push(lines.join('').trim());
    }
    return pages;
  } finally {
    await loading.destroy();
  }
}
