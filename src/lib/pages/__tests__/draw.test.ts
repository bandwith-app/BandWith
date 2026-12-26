import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ online: false, asked: 0, opened: 0, broken: false }));
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({ default: '/pdf.worker.mjs' }));
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  GlobalWorkerOptions: {},
  getDocument: () => {
    h.opened++;
    const doc = { numPages: 2, getPage: async () => ({ getViewport: () => ({ width: 600, height: 800 }) }) };
    return { promise: h.broken ? Promise.reject(new Error('Invalid PDF structure.')) : Promise.resolve(doc), destroy: async () => {} };
  },
}));
import { openPages } from '../draw';

const pdf = () => new Blob(['%PDF-1.7 …']);

describe('a PDF opened with no signal, its reader never read before', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', async () => {
      h.asked++;
      if (!h.online) throw new TypeError('Failed to fetch');
      return new Response('worker');
    });
  });
  it('waits for the signal instead of saying the page can’t be shown, and then opens', async () => {
    await expect(openPages(pdf())).rejects.toThrow('missing');
    // pdf.js remembers a worker that failed until the app is opened again: it isn't asked yet.
    expect(h.opened).toBe(0);
    h.online = true;
    expect((await openPages(pdf())).count).toBe(2);
    await openPages(pdf());
    expect(h.asked).toBe(2);
  });
  it('a broken file is still a broken file', async () => {
    h.broken = true;
    await expect(openPages(pdf())).rejects.toThrow('unreadable');
  });
});
