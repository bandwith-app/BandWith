/**
 * Draws the pages of a song: a PDF's, or a photo. One at a time, only when asked, and each lets its memory go:
 * a phone holds forty of them (decoded, a photo is 12 MB: all together they would close the app).
 */
import type { PdfDoc } from './pdf';
import type { Box, Page } from './paper';

/** A page above this is drawn less sharp instead of using more memory. */
const MAX_PIXELS = 6_000_000;
const MAX_SIDE = 4096;

export type PageSource = { kind: 'pdf'; doc: PdfDoc; count: number; w: number; h: number; close: () => void } | { kind: 'picture'; url: string; count: 1; w: number; h: number; close: () => void };

/** What the file really is: a name can lie, and an old upload may have none. */
export async function isPdf(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await bytesOf(file.slice(0, 1024)));
  for (let i = 0; i + 4 < head.length; i++) if (head[i] === 0x25 && head[i + 1] === 0x50 && head[i + 2] === 0x44 && head[i + 3] === 0x46 && head[i + 4] === 0x2d) return true;
  return false;
}

/** Blob.arrayBuffer, also where a file has none. */
export const bytesOf = (b: Blob): Promise<ArrayBuffer> =>
  typeof b.arrayBuffer === 'function'
    ? b.arrayBuffer()
    : new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result as ArrayBuffer);
        r.onerror = () => reject(r.error ?? new Error('unreadable'));
        r.readAsArrayBuffer(b);
      });

const loadPicture = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('unreadable'));
    i.src = url;
  });

/** Opens a file for drawing. Throws 'password', 'unreadable', or 'missing': what reads PDFs isn't on this device yet, and there is no signal. */
export async function openPages(file: Blob): Promise<PageSource> {
  if (await isPdf(file)) {
    const { openPdf } = await import('./pdf').catch(() => Promise.reject(new Error('missing')));
    let open: Awaited<ReturnType<typeof openPdf>>;
    try {
      open = await openPdf(await bytesOf(file));
    } catch (e) {
      const { name, message } = (e ?? {}) as { name?: string; message?: string };
      throw new Error(name === 'PasswordException' ? 'password' : message === 'missing' ? 'missing' : 'unreadable');
    }
    try {
      const first = (await open.doc.getPage(1)).getViewport({ scale: 1 });
      return { kind: 'pdf', doc: open.doc, count: open.doc.numPages, w: Math.round(first.width), h: Math.round(first.height), close: open.close };
    } catch {
      open.close();
      throw new Error('unreadable');
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const i = await loadPicture(url);
    return { kind: 'picture', url, count: 1, w: i.naturalWidth || 1, h: i.naturalHeight || 1, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('unreadable');
  }
}

/** Gives a canvas's memory back now (Safari keeps it for long otherwise). */
export const letGo = (c: HTMLCanvasElement | null | undefined) => {
  if (!c) return;
  c.width = 0;
  c.height = 0;
  c.remove();
};

export interface Drawing {
  /** `box`: the sheet, on a photo whose table was taken away. */
  canvas: Promise<{ canvas: HTMLCanvasElement; w: number; h: number; text: string; box?: Box } | null>;
  cancel: () => void;
}

/** One page `width` CSS pixels wide, as sharp as the screen shows. null: called off. */
export function drawPage(source: PageSource, page: Pick<Page, 'n' | 'turn' | 'white'>, width: number, sharp = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 3), words = true): Drawing {
  let off = false;
  let stop: (() => void) | null = null;
  const turn = page.turn ?? 0;
  const run = async () => {
    const canvas = document.createElement('canvas');
    if (source.kind === 'pdf') {
      const at = await source.doc.getPage(Math.min(page.n, source.count));
      if (off) return null;
      const rotation = (at.rotate + turn * 90) % 360;
      const base = at.getViewport({ scale: 1, rotation });
      const scale = scaleFor(base.width, base.height, width, sharp);
      const viewport = at.getViewport({ scale, rotation });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const task = at.render({ canvas, viewport });
      stop = () => task.cancel();
      try {
        await task.promise;
      } catch (e) {
        letGo(canvas);
        if (off) return null;
        throw e;
      }
      stop = null;
      // pdf.js keeps every picture of a page it drew until this: a long scanned PDF would fill the phone's memory.
      const text = words ? await at.getTextContent().then(({ items }) => items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join(''), () => '') : '';
      at.cleanup();
      if (off) {
        letGo(canvas);
        return null;
      }
      return { canvas, w: Math.round(base.width), h: Math.round(base.height), text };
    }
    const img = await loadPicture(source.url);
    if (off) return null;
    const [w, h] = turn % 2 ? [img.naturalHeight, img.naturalWidth] : [img.naturalWidth, img.naturalHeight];
    const scale = Math.min(1, scaleFor(w, h, width, sharp));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const x = canvas.getContext('2d');
    if (!x) throw new Error('canvas');
    x.imageSmoothingQuality = 'high';
    x.translate(canvas.width / 2, canvas.height / 2);
    x.rotate((turn * Math.PI) / 2);
    x.drawImage(img, (-img.naturalWidth * scale) / 2, (-img.naturalHeight * scale) / 2, img.naturalWidth * scale, img.naturalHeight * scale);
    // The photo itself, decoded, is let go with the element.
    img.src = '';
    if (!page.white) return { canvas, w, h, text: '' };
    const all = x.getImageData(0, 0, canvas.width, canvas.height);
    const box = whiten(all.data, canvas.width, canvas.height);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.putImageData(all, 0, 0);
    return { canvas, w, h, text: '', ...(box ? { box } : {}) };
  };
  return {
    canvas: run(),
    cancel: () => {
      off = true;
      stop?.();
    },
  };
}

const scaleFor = (w: number, h: number, width: number, sharp: number) => {
  const fit = width / w;
  return fit * Math.min(sharp, Math.sqrt(MAX_PIXELS / (w * fit * h * fit)), MAX_SIDE / (Math.max(w, h) * fit));
};

/** How many cells across the short side of a photo its light is read in: the same for a small picture and a whole page. */
const CELLS = 64;

/**
 * A photo on whiter paper, in place: each spot is measured against the paper around it, so the shadows go and the ink
 * stays. The dark table the sheet lies on goes white too. Gives back where the sheet is, when there was a table.
 */
export function whiten(rgba: Uint8ClampedArray, w: number, h: number): Box | undefined {
  const step = Math.max(1, Math.min(w, h) / CELLS);
  const gw = Math.ceil(w / step);
  const gh = Math.ceil(h / step);
  const n = gw * gh;
  // The light in each cell.
  const sum = new Float64Array(n * 3);
  const count = new Uint32Array(n);
  const col = Uint16Array.from({ length: w }, (_, x) => Math.min(gw - 1, Math.floor(x / step)));
  for (let y = 0; y < h; y++) {
    const row = Math.min(gh - 1, Math.floor(y / step)) * gw;
    for (let x = 0; x < w; x++) {
      const c = row + col[x];
      const o = (y * w + x) * 4;
      sum[c * 3] += rgba[o];
      sum[c * 3 + 1] += rgba[o + 1];
      sum[c * 3 + 2] += rgba[o + 2];
      count[c]++;
    }
  }
  for (let c = 0; c < n; c++) for (let q = 0; q < 3; q++) sum[c * 3 + q] /= count[c] || 1;
  // The brightest near each cell is the paper there: ink is thinner than that. The fourth: how much of it is table.
  const near = new Float32Array(n * 4);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++)
      for (let y = Math.max(0, j - 2); y <= Math.min(gh - 1, j + 2); y++)
        for (let x = Math.max(0, i - 2); x <= Math.min(gw - 1, i + 2); x++)
          for (let q = 0; q < 3; q++) near[(j * gw + i) * 4 + q] = Math.max(near[(j * gw + i) * 4 + q], sum[(y * gw + x) * 3 + q]);
  // The table: dark, and reaching the photo's edge.
  const light = (c: number) => sum[c * 3] * 0.3 + sum[c * 3 + 1] * 0.59 + sum[c * 3 + 2] * 0.11;
  let bright = 0;
  for (let c = 0; c < n; c++) bright = Math.max(bright, light(c));
  const table = new Uint8Array(n);
  const todo: number[] = [];
  const look = (c: number) => {
    if (table[c] || light(c) >= bright * 0.46) return;
    table[c] = 1;
    todo.push(c);
  };
  for (let i = 0; i < gw; i++) [i, (gh - 1) * gw + i].forEach(look);
  for (let j = 0; j < gh; j++) [j * gw, j * gw + gw - 1].forEach(look);
  let gone = 0;
  while (todo.length) {
    const c = todo.pop()!;
    gone++;
    const i = c % gw;
    if (i) look(c - 1);
    if (i < gw - 1) look(c + 1);
    if (c >= gw) look(c - gw);
    if (c < n - gw) look(c + gw);
  }
  let box: Box | undefined;
  // A thin dark edge isn't a table, nor is a photo dark almost everywhere.
  if (gone > gw && gone < n * 0.6) {
    let [l, r, t, b] = [gw, 0, gh, 0];
    for (let c = 0; c < n; c++) {
      const [i, j] = [c % gw, Math.floor(c / gw)];
      if (!table[c]) {
        l = Math.min(l, i);
        r = Math.max(r, i + 1);
        t = Math.min(t, j);
        b = Math.max(b, j + 1);
        continue;
      }
      // With the edge of the sheet beside it.
      for (let y = Math.max(0, j - 1); y <= Math.min(gh - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(gw - 1, i + 1); x++) near[(y * gw + x) * 4 + 3] = 1;
    }
    const at = (v: number, of: number) => Math.round(Math.min(1, (v * step) / of) * 1e4) / 1e4;
    box = [at(l, w), at(t, h), at(r, w) - at(l, w), at(b, h) - at(t, h)];
  }
  // Each spot against the paper there, read between the cells around it.
  const line = new Float32Array(gw * 4);
  for (let y = 0; y < h; y++) {
    const v = Math.min(gh - 1, Math.max(0, (y + 0.5) / step - 0.5));
    const j = Math.floor(v);
    const under = Math.min(gh - 1, j + 1) * gw * 4;
    for (let k = 0; k < gw * 4; k++) line[k] = near[j * gw * 4 + k] * (1 - v + j) + near[under + k] * (v - j);
    for (let x = 0; x < w; x++) {
      const u = Math.min(gw - 1, Math.max(0, (x + 0.5) / step - 0.5));
      const i = Math.floor(u) * 4;
      const i2 = Math.min(gw - 1, Math.floor(u) + 1) * 4;
      const f = u - Math.floor(u);
      const veil = line[i + 3] * (1 - f) + line[i2 + 3] * f;
      const o = (y * w + x) * 4;
      for (let q = 0; q < 3; q++) {
        const ink = rgba[o + q] / Math.max(40, line[i + q] * (1 - f) + line[i2 + q] * f);
        const shade = 255 * Math.max(0, Math.min(1, (ink - 0.32) / 0.54));
        rgba[o + q] = shade + (255 - shade) * veil;
      }
    }
  }
  return box;
}

/** The shade above which a spot is paper (of 765: red, green and blue together). */
const INK = 690;

/** Where the ink is, with a little air. A blank page, or one written to its edges: undefined. */
export function printedPart(rgba: Uint8ClampedArray, w: number, h: number): Box | undefined {
  let left = w;
  let right = -1;
  const ink = new Array<number>(h).fill(0);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (rgba[o] + rgba[o + 1] + rgba[o + 2] >= INK) continue;
      ink[y]++;
      if (x < left) left = x;
      if (x > right) right = x;
    }
  let first = ink.findIndex((n) => n > 0);
  if (first < 0) return undefined;
  let last = h - 1;
  while (!ink[last]) last--;
  // A page number alone at the foot doesn't count: a half page isn't stretched down to it.
  let u = last;
  while (u > first && ink[u]) u--;
  let g = u;
  while (g > first && !ink[g]) g--;
  if (last - u < h * 0.03 && u - g > h * 0.05 && Math.max(...ink.slice(u, last + 1)) < w * 0.12) last = g;
  const air = Math.max(1, Math.round(w / 40));
  left = Math.max(0, left - air);
  first = Math.max(0, first - air);
  right = Math.min(w, right + 1 + air);
  last = Math.min(h, last + 1 + air);
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  const box: Box = [round(left / w), round(first / h), round((right - left) / w), round((last - first) / h)];
  return box[2] > 0.97 && box[3] > 0.97 ? undefined : box;
}

export interface Looked {
  /** A small picture of it. */
  thumb: string;
  w: number;
  h: number;
  box?: Box;
  /** It is a photo: its paper can be made whiter. */
  photo?: true;
}

let line: Promise<unknown> = Promise.resolve();

/** A small picture of the page, its size and its printed part. One page at a time, whoever asks: forty photos never open together. */
export function lookAt(source: PageSource, page: Pick<Page, 'n' | 'turn' | 'white'>, still: () => boolean = () => true): Promise<Looked | null> {
  const job = line.then(async () => {
    if (!still()) return null;
    const drawn = await drawPage(source, page, 240, 1, false).canvas;
    if (!drawn) return null;
    const { canvas, w, h } = drawn;
    try {
      const x = canvas.getContext('2d');
      // A photo's edges are the table it lies on, taken away with whiter paper: only a PDF's margins are known to be empty.
      const box = x && source.kind === 'pdf' ? printedPart(x.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height) : drawn.box;
      return { thumb: canvas.toDataURL('image/jpeg', 0.8), w, h, ...(box ? { box } : {}), ...(source.kind === 'picture' ? { photo: true as const } : {}) };
    } finally {
      letGo(canvas);
    }
  });
  line = job.catch(() => undefined);
  return job;
}
