import { describe, expect, it } from 'vitest';
import { putOn, viewOf, type PencilMark, type PencilPage } from '../pencil';
import { anchorOn, boxOf, drawOnPaper, fileKey, lostOn, placed, rubbed, sheetOf, textUnderFinger, turned, turnsTo, applyOnPaper, type Sheet } from '../paperMarks';

const score = 'sb://song-files/band/chart/1f-ferry.pdf';
const page = { id: 'a', n: 2, w: 100, h: 140 };
const sheet = (over = {}) => sheetOf({ ...page, ...over }, score);
const at = (s: Sheet, x: number, y: number, more = {}): PencilMark => ({ a: anchorOn(s, { x, y }), k: 'breath', f: s.f, id: 'm', ...more });
const near = (p: { x: number; y: number }, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x, 3);
  expect(p.y).toBeCloseTo(y, 3);
};

describe('a mark on a page stays on its spot', () => {
  it('names the file and its page, whatever place the page has in the order', () => {
    const m = at(sheet(), 0.25, 0.5);
    // Ordered by an admin: another id, the same page of the same file.
    expect(turnsTo(m, sheet({ id: 'zz' }))).toBe(0);
    expect(turnsTo(m, sheet({ n: 1 }))).toBeNull();
    expect(turnsTo(m, sheet({ file: 'band/s/other.jpg' }))).toBeNull();
    expect(viewOf(m)).toBe('paper');
  });
  it('is the same file in the band’s folder and in the suggestion’s, and behind a signed link', () => {
    expect(fileKey('sb://song-files/band/suggestions/me/chart/1f-ferry.pdf')).toBe(fileKey(score));
    expect(fileKey('https://x.co/storage/v1/object/sign/song-files/band/chart/1f-ferry.pdf?token=1#p')).toBe(fileKey(score));
  });
  it('goes round with a page that is turned, and comes back with it', () => {
    const m = at(sheet(), 0.25, 0.1);
    const right = sheet({ turn: 1, w: 140, h: 100 });
    // The top left corner of the paper is now at the top right.
    near(placed(m, right)!, 0.9, 0.25);
    near(placed(m, sheet({ turn: 2 }))!, 0.75, 0.9);
    near(placed(m, sheet({ turn: 3, w: 140, h: 100 }))!, 0.1, 0.75);
    // Written on the turned page, then turned back.
    const n = at(right, 0.9, 0.25);
    near(placed(n, sheet())!, 0.25, 0.1);
    for (const d of [0, 1, 2, 3] as const) near(turned(turned({ x: 0.2, y: 0.7 }, d), ((4 - d) % 4) as 0), 0.2, 0.7);
  });
  it('isn’t moved by a page cropped or made whiter', () => {
    const m = at(sheet(), 0.25, 0.5);
    near(placed(m, sheet({ box: [0.1, 0.1, 0.8, 0.8], white: true }))!, 0.25, 0.5);
  });
  it('is lost only when its page isn’t there', () => {
    const here = at(sheet(), 0.2, 0.2), gone = at(sheet({ n: 3 }), 0.2, 0.2), word = { a: 'ferry lights|0|1', k: 'breath' };
    expect(lostOn([here, gone, word], [sheet()])).toEqual([gone]);
  });
  it('never shows on the words or the chart, and isn’t counted lost there', () => {
    const p = { view: 'words', places: [], notes: [], printed: [], width: 300, part: null, parts: [], px: 15, wide: () => 10 } as unknown as PencilPage;
    expect(putOn([at(sheet(), 0.2, 0.2)], p, 'Ferry lights')).toMatchObject({ drawn: [], lost: [] });
    expect(putOn([at(sheet(), 0.2, 0.2)], { ...p, view: 'chart' }, '')).toMatchObject({ drawn: [], lost: [] });
  });
});

describe('the tools on a page', () => {
  const s = sheet();
  it('a tap writes, and a tap on it rubs it out; another color or another tool stays', () => {
    const one = applyOnPaper([], s, 'breath', { x: 0.3, y: 0.3 }, null, 1);
    expect(one).toEqual([{ a: 'p|2|0.3,0.3', k: 'breath', f: '1f-ferry.pdf' }]);
    expect(applyOnPaper(one, s, 'breath', { x: 0.301, y: 0.302 }, null, 1)).toEqual([]);
    expect(applyOnPaper(one, s, 'stop', { x: 0.301, y: 0.302 }, null, 1)).toHaveLength(2);
    const yellow = applyOnPaper([], s, 'marker', { x: 0.2, y: 0.5 }, { x: 0.6, y: 0.5 }, 1, 'y');
    expect(yellow[0]).toMatchObject({ t: 'y', to: '0.6,0.5' });
    expect(applyOnPaper(yellow, s, 'marker', { x: 0.4, y: 0.5 }, null, 1, 'b')).toHaveLength(2);
    expect(applyOnPaper(yellow, s, 'marker', { x: 0.4, y: 0.5 }, null, 1, 'y')).toEqual([]);
  });
  it('a highlight over another takes its place', () => {
    const small = applyOnPaper([], s, 'marker', { x: 0.3, y: 0.5 }, { x: 0.4, y: 0.5 }, 1, 'y');
    const over = applyOnPaper(small, s, 'marker', { x: 0.2, y: 0.5 }, { x: 0.6, y: 0.5 }, 1, 'b');
    expect(over).toHaveLength(1);
    expect(over[0]).toMatchObject({ t: 'b' });
  });
  it('a line keeps its ends and corners, and any line fits what the server takes', () => {
    const l = Array.from({ length: 41 }, (_, i) => ({ x: 0.1 + Math.min(i, 20) * 0.01, y: 0.1 + Math.max(0, i - 20) * 0.01 }));
    const [m] = drawOnPaper([], s, l);
    expect(m).toMatchObject({ a: 'p|2|0.1,0.1', k: 'draw', d: '0.1,0.1 0.3,0.1 0.3,0.3' });
    const wild = Array.from({ length: 6000 }, (_, i) => ({ x: (i * 0.377) % 1, y: (i * 0.713) % 1 }));
    expect(JSON.stringify(drawOnPaper([], s, wild)[0]).length).toBeLessThan(16000);
  });
  it('the eraser: a tap takes the nearest, a pull all that it goes over; also on a page turned since', () => {
    const wide = { ...at(s, 0.2, 0.5, { k: 'marker', t: 'y', to: '0.8,0.5' }), id: 'wide' };
    const small = { ...at(s, 0.5, 0.5), id: 'small' };
    expect(rubbed([wide, small], s, { x: 0.5, y: 0.5 }, 1, true)).toEqual([small]);
    expect(rubbed([wide, small], s, { x: 0.5, y: 0.5 }, 1, false)).toEqual([wide, small]);
    expect(rubbed([wide, small], s, { x: 0.5, y: 0.9 }, 1, true)).toEqual([]);
    const t = sheet({ turn: 1, w: 140, h: 100 });
    expect(rubbed([small], t, placed(small, t)!, 1, true)).toEqual([small]);
  });
  it('words are found again under a finger, and never run off the part that shows', () => {
    const m = { ...at(s, 0.7, 0.5, { k: 'text', t: 'watch the drummer' }), id: 't' };
    const b = boxOf(m, 1.4, { l: 0, r: 900 });
    expect(b.x + b.w).toBeLessThanOrEqual(900);
    expect(textUnderFinger([m], s, { x: 0.72, y: 0.495 }, 1)).toBe(m);
    expect(textUnderFinger([m], s, { x: 0.1, y: 0.1 }, 1)).toBeNull();
  });
});
