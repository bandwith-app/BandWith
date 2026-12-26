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
import { openPages, whiten } from '../draw';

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

describe('whiter paper', () => {
  /** A photo: `at` gives the shade of a spot. */
  const photo = (w: number, h: number, at: (x: number, y: number) => number) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([at(x, y), at(x, y), at(x, y), 255], (y * w + x) * 4);
    return d;
  };
  const shade = (d: Uint8ClampedArray, w: number, x: number, y: number) => d[(y * w + x) * 4];
  const line = (x: number, y: number) => y % 40 < 2 && x > 40 && x < 200;

  it('a shadow across the sheet goes, the ink stays; no table, nothing cut away', () => {
    const d = photo(240, 320, (x, y) => (line(x, y) ? 0.15 : 1) * (230 - y * 0.35));
    expect(whiten(d, 240, 320)).toBeUndefined();
    for (const y of [10, 150, 310]) expect(shade(d, 240, 20, y)).toBeGreaterThan(240);
    for (const y of [0, 160, 280]) expect(shade(d, 240, 100, y)).toBeLessThan(60);
  });
  it('on a dark table: the table goes white, and the page is the sheet', () => {
    const sheet = (x: number, y: number) => x >= 40 && x < 200 && y >= 40 && y < 280;
    const d = photo(240, 320, (x, y) => (sheet(x, y) ? 215 : 50));
    const box = whiten(d, 240, 320)!;
    expect(shade(d, 240, 5, 5)).toBe(255);
    expect(shade(d, 240, 235, 160)).toBe(255);
    [40 / 240, 40 / 320, 160 / 240, 240 / 320].forEach((v, i) => expect(Math.abs(box[i] - v)).toBeLessThan(0.04));
  });
  it('the same at any size: the small picture and the page agree', () => {
    const at = (w: number, h: number) => whiten(photo(w, h, (x, y) => (x > w * 0.2 && x < w * 0.8 && y > h * 0.15 && y < h * 0.9 ? 210 : 45)), w, h)!;
    const [a, b] = [at(120, 160), at(900, 1200)];
    a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(0.04));
  });
});
