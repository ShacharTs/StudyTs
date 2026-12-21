import { printDocument } from '../pdfExport/printDocument';
import { areaLog } from '../../core/logger';

const canvasLog = areaLog('canvas');

/** Opens the print dialog (browser) or the PDF preview (desktop app) for the document. */
export function requestPrint(): void {
  printDocument().catch((err: unknown) => {
    canvasLog.error('Print failed', undefined, err);
  });
}
