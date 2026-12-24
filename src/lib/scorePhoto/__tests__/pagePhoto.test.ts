import { describe, expect, it } from 'vitest';
import { DARK_PAPER, findPage, lookAtPage, pageSize, SMALL_GAP, straighten, toPhoto, turned, wholePicture, type Pixels, type Quad } from '../pagePhoto';

/** A flat page: paper, `staves` staves of five lines, `gap` pixels between lines. */
function sheet({ w = 900, h = 1200, staves = 5, gap = 14, paper = 240, ink = 20, side = 80 } = {}): Pixels & { data: Uint8ClampedArray } {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  const put = (x: number, y: number, v: number) => data.fill(v, (y * w + x) * 4, (y * w + x) * 4 + 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x, y, paper);
  for (let s = 0; s < staves; s++)
    for (let l = 0; l < 5; l++) for (let t = 0; t < 2; t++) for (let x = side; x < w - side; x++) put(x, 120 + s * Math.round((h - 240) / staves) + l * gap + t, ink);
  return { data, width: w, height: h };
}

/** The page lying on a table, seen at an angle; `table` gives the wood's tone, `light` a shadow on everything. */
function onTable(page: Pixels, quad: Quad, w: number, h: number, table: (x: number, y: number) => number, light = (_x: number, _y: number) => 1): Pixels {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  const m = toPhoto([quad[0], quad[1], quad[2], quad[3]], page.width, page.height);
  // Backwards: the photo's point for each page point, painted a little larger than one pixel.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.fill(table(x, y) * light(x, y), (y * w + x) * 4, (y * w + x) * 4 + 3);
  for (let y = 0; y < page.height; y += 0.5)
    for (let x = 0; x < page.width; x += 0.5) {
      const d = m[6] * x + m[7] * y + 1;
      const px = Math.floor((m[0] * x + m[1] * y + m[2]) / d);
      const py = Math.floor((m[3] * x + m[4] * y + m[5]) / d);
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      data.fill(page.data[(Math.floor(y) * page.width + Math.floor(x)) * 4] * light(px, py), (py * w + px) * 4, (py * w + px) * 4 + 3);
    }
  return { data, width: w, height: h };
}

const furthest = (a: Quad, b: Quad) => Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));
const LYING: Quad = [{ x: 90, y: 70 }, { x: 640, y: 95 }, { x: 680, y: 900 }, { x: 60, y: 880 }];
const page = sheet({ w: 600, h: 800, gap: 12 });

describe('finding the page', () => {
  it('finds it on a dark table', () => {
    const got = findPage(onTable(page, LYING, 750, 1000, () => 40));
    expect(got.found).toBe(true);
    expect(furthest(got.quad, LYING)).toBeLessThan(12);
  });
  it('keeps to the paper on a warm, lighter wooden table', () => {
    const got = findPage(onTable(page, LYING, 750, 1000, (x) => 105 + 18 * Math.sin(x / 9)));
    expect(got.found).toBe(true);
    expect(furthest(got.quad, LYING)).toBeLessThan(12);
  });
  it('keeps the half that lies in the shadow of the phone', () => {
    const got = findPage(onTable(page, LYING, 750, 1000, () => 40, (x) => 1 - 0.42 * Math.min(1, Math.max(0, (x - 260) / 160))));
    expect(got.found).toBe(true);
    expect(furthest(got.quad, LYING)).toBeLessThan(16);
  });
  it('takes the whole picture when the page fills it', () => {
    expect(findPage(page)).toEqual({ quad: wholePicture(600, 800), found: false });
  });
});

describe('making it straight', () => {
  it('brings slanted staff lines back level', () => {
    const photo = onTable(page, LYING, 750, 1000, () => 40);
    const flat = straighten(photo, LYING, 600, 800);
    const dark = (x: number) => Array.from({ length: 60 }, (_, i) => i + 100).find((y) => flat.data[(y * 600 + x) * 4] < 130)!;
    expect(Math.abs(dark(120) - dark(480))).toBeLessThanOrEqual(2);
  });
  it('hardly enlarges what was taken, and keeps to the model’s size and tiles', () => {
    const s = pageSize(wholePicture(1000, 1400));
    expect(s.width).toBeLessThanOrEqual(1000 * 1.25 + 28);
    expect([s.width % 28, s.height % 28]).toEqual([0, 0]);
    const big = pageSize(wholePicture(6000, 8000));
    expect(Math.max(big.width, big.height)).toBeLessThanOrEqual(2576);
  });
  it('turns a quarter to the right, four times is where it was', () => {
    const once = turned(page);
    expect([once.width, once.height]).toEqual([800, 600]);
    // Compared by hand: a matcher walks two million numbers one by one.
    expect(turned(turned(turned(once))).data.every((v, i) => v === page.data[i])).toBe(true);
  });
});

describe('is it good enough to read', () => {
  const problems = (p: Pixels) => lookAtPage(p).problems;
  /** Out of focus: each point the mean of those above and below (twice gives the soft slopes of a lens). */
  const soft = (p: Pixels, r: number): Pixels => {
    const data = new Uint8ClampedArray(p.data);
    for (let y = r; y < p.height - r; y++)
      for (let x = 0; x < p.width; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) s += p.data[((y + k) * p.width + x) * 4];
        data.fill(s / (2 * r + 1), (y * p.width + x) * 4, (y * p.width + x) * 4 + 3);
      }
    return { ...p, data };
  };
  it('has nothing to say about a clean page', () => {
    const look = lookAtPage(sheet());
    expect(look.problems).toEqual([]);
    expect(look.staves).toBe(5);
    expect(look.gap).toBeCloseTo(14, 0);
  });
  it('says dark', () => expect(problems(sheet({ paper: DARK_PAPER - 15, ink: 8 }))).toContain('dark'));
  it('says blurred', () => expect(problems(soft(soft(sheet({ gap: 16 }), 3), 3))).toEqual(['blurred']));
  it('says the notes are small, under the size the readings went wrong at', () => {
    expect(problems(sheet({ gap: Math.floor(SMALL_GAP) }))).toEqual(['small']);
    expect(problems(sheet({ gap: Math.ceil(SMALL_GAP) + 1 }))).toEqual([]);
  });
  it('says the music runs over the edge', () => expect(problems(sheet({ side: 0 }))).toEqual(['cut']));
  it('says there is no music', () => expect(problems(sheet({ staves: 0 }))).toEqual(['no-staves']));
});
