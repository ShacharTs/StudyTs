'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const MAX_NAME_CHARS = 80;
const PREVIEW_SIZE = { width: 1000, height: 820 };

// The document title names the saved file, so drop what Windows does not allow in a file name.
function pdfFileName(title) {
  const cleaned = String(title || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_CHARS)
    .trim();
  return `${cleaned || 'StudyTs'}.pdf`;
}

/**
 * Electron has no print preview of its own (window.print() only opens the system dialog), so the desktop app prints the
 * page to a PDF itself and opens it in a window with the PDF viewer, which has the Save and Print buttons.
 * If the viewer cannot open the file, the system's default PDF app does.
 */
function createPdfPreview({ BrowserWindow, shell, tempDir, fsImpl = fs, log = console }) {
  return async function preview(webContents, title) {
    // @page in the app's print CSS sets margin 0 and an automatic size, so A4 is only the paper the sheets are laid out on.
    const data = await webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, pageSize: 'A4', margins: { marginType: 'none' } });
    const dir = fsImpl.mkdtempSync(path.join(tempDir, 'studyts-pdf-'));
    const file = path.join(dir, pdfFileName(title));
    fsImpl.writeFileSync(file, data);

    const win = new BrowserWindow({
      ...PREVIEW_SIZE,
      title: pdfFileName(title),
      autoHideMenuBar: true,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    // Only the generated file may load here; a link inside the PDF must not turn this window into a browser.
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.on('closed', () => {
      try {
        fsImpl.rmSync(dir, { recursive: true, force: true });
      } catch (err) {
        log.warn(`Could not remove the temporary PDF ${dir}: ${err.message}`);
      }
    });
    try {
      await win.loadURL(pathToFileURL(file).href);
    } catch (err) {
      log.warn(`The PDF viewer could not open ${file}: ${err.message}; using the default PDF app`);
      win.destroy();
      const failure = await shell.openPath(file);
      if (failure) throw new Error(failure);
    }
    return file;
  };
}

module.exports = { createPdfPreview, pdfFileName };
