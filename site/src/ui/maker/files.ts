/** Files made in the page and handed to the reader: nothing goes to a server. */
import type { Page } from './paper';

/** The pages as one PDF. A page with a name Helvetica can't write goes in as a picture. */
export async function pdfOf(pages: Page[], snug = false): Promise<Blob> {
  const [{ bookPdf, writable }, { paint, blobOf }] = await Promise.all([import('./pdf'), import('./paint')]);
  const parts = await Promise.all(pages.map(async (page) => {
    if (writable(page)) return page;
    const cv = paint(page, 3, snug);
    return { page, jpeg: new Uint8Array(await (await blobOf(cv, 'image/jpeg', 0.92)).arrayBuffer()), w: cv.width, h: cv.height };
  }));
  return new Blob([bookPdf(parts) as BlobPart], { type: 'application/pdf' });
}

/** Starts the download. */
export function give(blob: Blob, name: string) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = name;
  a.click(); // not in the document: nothing on the page listens to this click
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
