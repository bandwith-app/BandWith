/**
 * From a phone photo to a straight page, on the device: where the sheet of
 * paper is, the same sheet seen from the front, and whether it is good enough
 * to be read. Only arithmetic on pixels here (no canvas), so it is tested in
 * Node; pagePicture.ts does the browser's part.
 */
import { MODEL_MAX_EDGE, MODEL_MAX_TILES, MODEL_TILE } from './format';

export interface Point {
  x: number;
  y: number;
}
/** The page's corners, from the top left one, clockwise. */
export type Quad = [Point, Point, Point, Point];

export interface Pixels {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

// ----------------------------------------------------------------- corners --

/** Lightness, 0–255, of a small copy of the picture (each cell the mean of its pixels). */
export function smallGray({ data, width, height }: Pixels, long: number): { gray: Float32Array; w: number; h: number } {
  const step = Math.max(1, Math.max(width, height) / long);
  const w = Math.max(1, Math.floor(width / step));
  const h = Math.max(1, Math.floor(height / step));
  const gray = new Float32Array(w * h);
  // Every pixel of a 12-megapixel photo is more than needed: four by four of each cell.
  const skip = Math.max(1, Math.floor(step / 4));
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * step);
    const y1 = Math.min(height, Math.max(y0 + 1, Math.floor((y + 1) * step)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * step);
      const x1 = Math.min(width, Math.max(x0 + 1, Math.floor((x + 1) * step)));
      let sum = 0;
      let n = 0;
      for (let v = y0; v < y1; v += skip) {
        for (let u = x0; u < x1; u += skip) {
          const i = (v * width + u) * 4;
          sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          n++;
        }
      }
      gray[y * w + x] = sum / n;
    }
  }
  return { gray, w, h };
}

/** The lightness that best splits the picture in two (Otsu), and how far apart the two halves are. */
function split(gray: Float32Array): { at: number; apart: number } {
  const hist = new Float64Array(256);
  for (const g of gray) hist[Math.min(255, Math.max(0, Math.round(g)))]++;
  let total = 0;
  for (let i = 0; i < 256; i++) total += i * hist[i];
  let low = 0;
  let lowSum = 0;
  let best = 0;
  let at = 127;
  let apart = 0;
  for (let i = 0; i < 255; i++) {
    low += hist[i];
    lowSum += i * hist[i];
    const high = gray.length - low;
    if (!low || !high) continue;
    const gap = (total - lowSum) / high - lowSum / low;
    const v = low * high * gap * gap;
    if (v > best) {
      best = v;
      at = i;
      apart = gap;
    }
  }
  return { at, apart };
}

export const wholePicture = (width: number, height: number): Quad => [
  { x: 0, y: 0 },
  { x: width, y: 0 },
  { x: width, y: height },
  { x: 0, y: height },
];

export function quadArea(q: Quad): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

/** Four corners that go round once, none folded in. */
export function isConvex(q: Quad): boolean {
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 0) return false;
  }
  return true;
}

/**
 * The sheet of paper in the photo: the largest light area and its corners. `found` is false when nothing stands out (a scan, a screenshot, a
 * photo filled by the page): then it is the whole picture.
 */
export function findPage(pixels: Pixels): { quad: Quad; found: boolean } {
  const all = { quad: wholePicture(pixels.width, pixels.height), found: false };
  const { gray, w, h } = smallGray(pixels, 360);
  if (w < 20 || h < 20) return all;
  const { at, apart } = split(gray);
  if (apart < 30) return all;

  // A shadow across the page is darker than its lit half, and still lighter
  // than the table. So the limit goes down in steps. Of the areas that are a
  // clean four-sided shape, the page is the one with a real edge on every
  // side: a shadow ends softly, and an area that takes in the table ends at
  // the picture's border.
  let best: { quad: Quad; score: number } | null = null;
  for (const share of [1, 0.85, 0.7, 0.58, 0.47]) {
    const shape = lightShape(gray, w, h, at * share);
    if (!shape) continue;
    const area = quadArea(shape.quad);
    if (!isConvex(shape.quad) || area < w * h * 0.2 || area > w * h * 0.97) continue;
    if (shape.size / area < 0.88 || shape.size / area > 1.12) continue;
    const score = Math.min(...edges(gray, w, h, shape.quad)) + (0.15 * area) / (w * h);
    if (!best || score > best.score) best = { quad: shape.quad, score };
  }
  if (!best) return all;
  const kx = pixels.width / w;
  const ky = pixels.height / h;
  return { quad: best.quad.map((p) => ({ x: p.x * kx, y: p.y * ky })) as Quad, found: true };
}

/** For each side, how much lighter it is just inside than just outside (0 = no edge there, 1 = black outside). */
function edges(gray: Float32Array, w: number, h: number, q: Quad): number[] {
  const at = (x: number, y: number) => gray[Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))];
  return q.map((a, i) => {
    const b = q[(i + 1) % 4];
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Points inwards: the corners go round clockwise on screen.
    const nx = -(b.y - a.y) / long;
    const ny = (b.x - a.x) / long;
    let sum = 0;
    const steps = 24;
    for (let s = 1; s < steps; s++) {
      const x = a.x + ((b.x - a.x) * s) / steps;
      const y = a.y + ((b.y - a.y) * s) / steps;
      const inside = at(x + nx * 5, y + ny * 5);
      const outside = at(x - nx * 5, y - ny * 5);
      sum += Math.min(1, Math.max(0, (inside - outside) / Math.max(20, inside)));
    }
    return sum / (steps - 1);
  });
}

/** The largest area lighter than `limit`: how many cells, and its furthest point along each diagonal. */
function lightShape(gray: Float32Array, w: number, h: number, limit: number): { quad: Quad; size: number } | null {
  const seen = new Int32Array(w * h).fill(-1);
  const queue = new Int32Array(w * h);
  let best = { size: 0, id: -1 };
  let id = 0;
  for (let i = 0; i < gray.length; i++) {
    if (seen[i] !== -1 || gray[i] <= limit) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    seen[i] = id;
    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const n = ny * w + nx;
        if (seen[n] !== -1 || gray[n] <= limit) continue;
        seen[n] = id;
        queue[tail++] = n;
      }
    }
    if (tail > best.size) best = { size: tail, id };
    id++;
  }
  if (best.size < w * h * 0.15) return null;
  // Lone specks (a reflection touching the page) are no corner: some neighbours must be in too.
  const solid = (x: number, y: number) => {
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h && seen[(y + dy) * w + x + dx] === best.id) n++;
    return n >= 4;
  };
  const corner = [-Infinity, -Infinity, -Infinity, -Infinity];
  const quad = wholePicture(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (seen[y * w + x] !== best.id || !solid(x, y)) continue;
      const far = [-x - y, x - y, x + y, y - x];
      for (let k = 0; k < 4; k++) {
        if (far[k] > corner[k]) {
          corner[k] = far[k];
          quad[k] = { x: x + (k === 1 || k === 2 ? 1 : 0), y: y + (k >= 2 ? 1 : 0) };
        }
      }
    }
  }
  return { quad, size: best.size };
}

// ---------------------------------------------------------------- straight --

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The size to send a page at: the model's largest that keeps its shape, at
 * most a quarter larger than it was photographed, in whole tiles (so no pixel is moved there).
 */
export function pageSize(q: Quad): { width: number; height: number } {
  const w = Math.max(1, (dist(q[0], q[1]) + dist(q[3], q[2])) / 2);
  const h = Math.max(1, (dist(q[0], q[3]) + dist(q[1], q[2])) / 2);
  const maxCols = Math.floor(MODEL_MAX_EDGE / MODEL_TILE);
  let scale = Math.min(1.25, (maxCols * MODEL_TILE) / Math.max(w, h));
  for (;;) {
    const cols = Math.max(8, Math.round((w * scale) / MODEL_TILE));
    const rows = Math.max(8, Math.round((h * scale) / MODEL_TILE));
    if (cols <= maxCols && rows <= maxCols && cols * rows <= MODEL_MAX_TILES) return { width: cols * MODEL_TILE, height: rows * MODEL_TILE };
    scale *= 0.99;
  }
}

/** The 8 numbers that take a point of the straight page to its place in the photo. */
export function toPhoto(q: Quad, width: number, height: number): Float64Array {
  const d: Point[] = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  const m: number[][] = [];
  d.forEach(({ x, y }, i) => {
    const { x: u, y: v } = q[i];
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c || !m[c][c]) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k];
    }
  }
  return Float64Array.from(m.map((row, i) => row[8] / row[i]));
}

/** The page seen from the front. */
export function straighten(photo: Pixels, q: Quad, width: number, height: number): Pixels & { data: Uint8ClampedArray } {
  const c = toPhoto(q, width, height);
  const out = new Uint8ClampedArray(width * height * 4);
  const { data, width: W, height: H } = photo;
  for (let y = 0, o = 0; y < height; y++) {
    for (let x = 0; x < width; x++, o += 4) {
      const X = x + 0.5;
      const Y = y + 0.5;
      const k = c[6] * X + c[7] * Y + 1;
      const u = Math.min(W - 1.001, Math.max(0, (c[0] * X + c[1] * Y + c[2]) / k - 0.5));
      const v = Math.min(H - 1.001, Math.max(0, (c[3] * X + c[4] * Y + c[5]) / k - 0.5));
      const x0 = u | 0;
      const y0 = v | 0;
      const fx = u - x0;
      const fy = v - y0;
      const i = (y0 * W + x0) * 4;
      const j = i + W * 4;
      const a = (1 - fx) * (1 - fy);
      const b = fx * (1 - fy);
      const d = (1 - fx) * fy;
      const e = fx * fy;
      out[o] = data[i] * a + data[i + 4] * b + data[j] * d + data[j + 4] * e;
      out[o + 1] = data[i + 1] * a + data[i + 5] * b + data[j + 1] * d + data[j + 5] * e;
      out[o + 2] = data[i + 2] * a + data[i + 6] * b + data[j + 2] * d + data[j + 6] * e;
      out[o + 3] = 255;
    }
  }
  return { data: out, width, height };
}

/** A quarter turn clockwise. */
export function turned({ data, width, height }: Pixels): Pixels & { data: Uint8ClampedArray } {
  const out = new Uint8ClampedArray(data.length);
  const from = new Uint32Array(data.buffer, data.byteOffset, width * height);
  const to = new Uint32Array(out.buffer);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) to[x * height + (height - 1 - y)] = from[y * width + x];
  return { data: out, width: height, height: width };
}

// ------------------------------------------------------------- good enough --

export type PageProblem =
  /** The paper is too dark. */
  | 'dark'
  /** Out of focus, or the hand moved. */
  | 'blurred'
  /** Music runs into the edge of the page. */
  | 'cut'
  /** Too few pixels: taken from too far, or a small picture. */
  | 'small'
  /** No lines of music to be seen: another kind of picture. */
  | 'no-staves';

export interface PageLook {
  problems: PageProblem[];
  /** What was measured, for the tests and for finding the limits. */
  paper: number;
  sharp: number;
  staves: number;
  gap: number;
}

export const DARK_PAPER = 75;
export const SOFT_EDGE = 0.18;
/**
 * Pixels between two staff lines. At 13 to 14 the readings were nearly all
 * right, at 10 to 11 (a score of three staves on one page) most bars came out
 * a step off: then half a page at a time is the better photo.
 */
export const SMALL_GAP = 11.6;

/**
 * Looks at the straight page. The staff lines are the ruler: they are thin,
 * black and everywhere, so how steep their edges are says how sharp the
 * picture is, and how far apart they are says how large the notes came out.
 */
export function lookAtPage(page: Pixels): PageLook {
  const { data, width: w, height: h } = page;
  const at = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };
  const columns = 36;
  const reach = Math.max(6, Math.round(h / 90));
  const paperSeen: number[] = [];
  const edges: number[] = [];
  const gaps: number[] = [];
  let staves = 0;
  const line = new Float32Array(h);
  /** Thin dark lines along a column: y of each, where the paper around is clearly lighter. */
  const linesAt = (x: number, note: boolean): number[] => {
    // Staff lines run across: a few pixels side by side lose the grain, not the lines.
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let k = 0; k < 6; k++) s += at(Math.min(w - 1, x + k), y);
      line[y] = s / 6;
    }
    const out: number[] = [];
    for (let y = 2; y < h - 2; y++) {
      if (!(line[y] <= line[y - 1] && line[y] < line[y + 1])) continue;
      let around = 0;
      for (let k = Math.max(0, y - reach); k <= Math.min(h - 1, y + reach); k++) around = Math.max(around, line[k]);
      const depth = around - line[y];
      if (depth < Math.max(10, around * 0.12)) continue;
      // Thin: back to light within a few pixels on both sides.
      const half = line[y] + depth / 2;
      let up = 1;
      while (up < reach && y - up >= 0 && line[y - up] < half) up++;
      let down = 1;
      while (down < reach && y + down < h && line[y + down] < half) down++;
      if (up + down > reach) continue;
      out.push(y);
      if (note) {
        let steep = 0;
        for (let k = y - up - 1; k < y + down + 1; k++) if (k >= 0 && k + 1 < h) steep = Math.max(steep, Math.abs(line[k + 1] - line[k]));
        edges.push(steep / depth);
        paperSeen.push(around);
      }
    }
    return out;
  };
  /** Runs of five lines the same distance apart: the top line and the distance. */
  const stavesIn = (ys: number[]) => {
    const found: { y: number; gap: number }[] = [];
    for (let i = 0; i + 4 < ys.length; i++) {
      const gap = (ys[i + 4] - ys[i]) / 4;
      if (gap < 3 || gap > h / 40) continue;
      if ([1, 2, 3].every((k) => Math.abs(ys[i + k] - ys[i] - gap * k) <= Math.max(1.2, gap * 0.16))) {
        found.push({ y: ys[i], gap });
        i += 4;
      }
    }
    return found;
  };

  const seen: number[] = [];
  for (let c = 0; c < columns; c++) {
    const x = Math.round(w * (0.08 + (0.84 * c) / (columns - 1)));
    const found = stavesIn(linesAt(Math.min(w - 7, x), true));
    seen.push(found.length);
    for (const s of found) gaps.push(s.gap);
  }
  const mid = (list: number[], share = 0.5) => (list.length ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))] : 0);
  staves = mid(seen, 0.75);

  // The paper itself, lines or not.
  const { gray } = smallGray(page, 60);
  const paper = mid([...gray], 0.7);
  const sharp = mid(edges);
  const gap = mid(gaps);

  // A whole staff at the very edge: the music goes on outside the picture.
  const edgeStaves = (x: number) => stavesIn(linesAt(x, false)).length;
  const inset = Math.max(1, Math.round(w * 0.004));
  const cut = staves > 0 && Math.max(edgeStaves(inset), edgeStaves(w - 7 - inset)) >= Math.max(1, Math.round(staves * 0.34));

  const problems: PageProblem[] = [];
  if (paper < DARK_PAPER) problems.push('dark');
  if (staves === 0) {
    // Dark or blurred enough to lose the lines says more than "no music here".
    if (!problems.length) problems.push(edges.length > columns * 4 && sharp < SOFT_EDGE ? 'blurred' : 'no-staves');
  } else {
    if (sharp < SOFT_EDGE) problems.push('blurred');
    if (gap < SMALL_GAP) problems.push('small');
    if (cut) problems.push('cut');
  }
  return { problems, paper, sharp, staves, gap };
}
