/**
 * Reads a PDF's pages. Loaded only when a song's PDF opens (pages/draw.ts): pdf.js stays out of the app's first
 * load. The `legacy` build, its worker and its fonts are files of the app, as the chat's (ChatPdfPages.tsx).
 */
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfDoc = PDFDocumentProxy;

const dataUrl = (dir: string) => new URL(`${import.meta.env.BASE_URL}pdfjs/${dir}/`, window.location.href).href;

/** Throws an error named PasswordException for one with a password. `close` cancels what is being drawn and frees its memory. */
export async function openPdf(bytes: ArrayBuffer): Promise<{ doc: PdfDoc; close: () => void }> {
  const options = {
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    cMapUrl: dataUrl('cmaps'),
    standardFontDataUrl: dataUrl('standard_fonts'),
    wasmUrl: dataUrl('wasm'),
    iccUrl: dataUrl('iccs'),
  };
  const task = getDocument(options);
  return { doc: await task.promise, close: () => void task.destroy() };
}

/** Its worker too, for a venue with no signal: the browser keeps it with the app once read (sw/shellWorker.ts). */
export const warmPdf = (): Promise<unknown> => fetch(workerUrl);
