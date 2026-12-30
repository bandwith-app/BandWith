import { describe, expect, it } from 'vitest';
import { drawOn, lineAt, nearest, putOn, rowsBetween, spotFor, textAt, textUnder, under, undone, applyTool as draw, type PencilMark, type PencilPage, type Spot } from '../pencil';
import type { NoteSpot } from '../noteShapes';

const LYRICS = 'Harbor lights are low\nEvery boat is home';
const words = (key: string, top: number): Spot[] => key.split(' ').map((_, i) => ({ a: `${key}|0|${i}`, r: { left: 20 + i * 70, top, width: 60, height: 24 } }));
const page = (o: Partial<PencilPage> = {}): PencilPage => ({ view: 'words', places: [...words('harbor lights are low', 40), ...words('every boat is home', 90)], notes: [], printed: [], width: 360, part: null, parts: [], px: 15, wide: (t) => t.length * 8, ...o });
const ids = (all: PencilMark[]) => all.map((m, i) => ({ ...m, id: m.id ?? `m${i}` }));
const write = (all: PencilMark[], k: Parameters<typeof draw>[3], i: number, j = i, p = page(), color?: string) => ids(draw(all, putOn(all, p, LYRICS), p, k, i, j, false, LYRICS, color));

const bar = (a: string, left: number): Spot => ({ a, r: { left, top: 100, width: 80, height: 50 } });
const chart = (names: string[]) => page({ view: 'chart', places: names.map((n, i) => bar(`c|${n}`, i * 80)) });
const note = (a: string, x: number): NoteSpot => ({ a, r: new DOMRect(x, 100, 10, 40), x, w: 10, y: 115, h: 8, lines: [100, 140], ink: [95, 125] });
const score = (part: string, bars: string[], notes: NoteSpot[]) => page({ view: 'score', part, parts: ['P1', 'P2'], places: bars.map((n, i) => bar(`c|${n}`, i * 80)), notes });

describe('a mark on the words', () => {
  it('is on its word, with the word and its line, and a second tap with the same tool takes it away', () => {
    const one = write([], 'circle', 1);
    expect(one).toMatchObject([{ k: 'circle', a: 'harbor lights are low|0|1' }]);
    expect(one[0].w).toBeTruthy();
    expect(putOn(one, page(), LYRICS).drawn[0]).toMatchObject({ from: 1, to: 1, on: 'place' });
    expect(write(one, 'circle', 1)).toEqual([]);
    expect(write(one, 'hold', 1)).toHaveLength(2);
  });
  it('pulled over a line break it is drawn in two pieces, and a hairpin goes on opening', () => {
    expect(rowsBetween(page().places, 2, 5)).toHaveLength(2);
    const [d] = putOn(write([], 'louder', 2, 5), page(), LYRICS).drawn;
    expect(d.shapes.map((s) => s.open)).toEqual([[0, 0.5], [0.5, 1]]);
  });
  it('follows its word when the line moves, and is never put on another word', () => {
    const one = write([], 'circle', 1);
    const moved = 'A new first line\nHarbor lights are low\nEvery boat is home';
    const p = page({ places: [...words('a new first line', 0), ...page().places] });
    expect(putOn(one, p, moved).drawn[0].from).toBe(5);
    const gone = 'Nothing here now\nEvery boat is home';
    const after = putOn(one, page({ places: [...words('nothing here now', 40), ...words('every boat is home', 90)] }), gone);
    expect(after.drawn).toEqual([]);
    expect(after.lost.map((m) => m.id)).toEqual(['m0']);
  });
  it('never jumps to a line that reads alike: its own written anew, it is lost; the line it ends on, it stops at its own', () => {
    const song = 'One line to play\nAnother line to play';
    const p = page({ places: [...words('one line to play', 0), ...words('another line to play', 50)] });
    const now = 'One line to play\nNobody knows this one';
    const after = page({ places: [...words('one line to play', 0), ...words('nobody knows this one', 50)] });
    const on = (i: number, j: number) => ids(draw([], putOn([], p, song), p, 'circle', i, j, false, song));
    expect(putOn(on(6, 6), after, now)).toMatchObject({ drawn: [], lost: [{ id: 'm0' }] });
    const other = 'Nobody knows this one\nAnother line to play';
    const swap = page({ places: [...words('nobody knows this one', 0), ...words('another line to play', 50)] });
    expect(putOn(on(2, 6), swap, other).lost).toHaveLength(1);
    expect(putOn(on(1, 5), after, now).drawn[0]).toMatchObject({ from: 1, to: 1 });
  });
  it('words typed on a word go under it, in the empty they stay where they are put, and are found again there', () => {
    const p = page();
    expect(textUnder(p.places[0].a, LYRICS)).toMatchObject({ k: 'text', a: 'harbor lights are low|0|0' });
    expect(textUnder(p.places[0].a, LYRICS).d).toBeUndefined();
    const m = { ...spotFor(p, false, 200, 74, LYRICS)!, id: 'x', t: 'softly' };
    expect(m.d).toBeTruthy();
    const { drawn } = putOn([m], p, LYRICS);
    expect(drawn[0].shapes[0].x).toBeCloseTo(200, 0);
    expect(textAt(drawn, 210, 74)?.src.id).toBe('x');
    // Near the right edge it is moved in, never cut.
    const far = putOn([{ ...spotFor(p, false, 350, 74, LYRICS)!, t: 'a long remark' }], p, LYRICS).drawn[0].shapes[0];
    expect(far.x + far.w).toBeLessThanOrEqual(360);
  });
  it('a line drawn by hand comes back where it was, and grows with the words', () => {
    const p = page();
    const line: [number, number][] = [[20, 66], [60, 70], [120, 66], [160, 70]];
    const all = ids(drawOn([], p, line, LYRICS));
    expect(all[0]).toMatchObject({ k: 'draw', a: 'harbor lights are low|0|0' });
    const pts = putOn(all, p, LYRICS).drawn[0].pts!;
    expect(pts[0][0]).toBeCloseTo(20, 0);
    expect(pts[pts.length - 1][1]).toBeCloseTo(70, 0);
    expect(lineAt(putOn(all, p, LYRICS).drawn, 90, 69)?.id).toBe('m0');
    expect(lineAt(putOn(all, p, LYRICS).drawn, 90, 140)).toBeNull();
  });
  it('one color of the highlighter pulled on from itself is one stroke; another takes the place of what it covers', () => {
    const y = write(write([], 'marker', 0, 1, page(), 'y'), 'marker', 1, 3, page(), 'y');
    expect(y).toHaveLength(1);
    expect(putOn(y, page(), LYRICS).drawn[0]).toMatchObject({ from: 0, to: 3, t: 'y' });
    expect(write(y, 'marker', 0, 3, page(), 'b').map((m) => m.t)).toEqual(['b']);
  });
});

describe('the eraser', () => {
  it('a tap takes one thing, the smallest there; pulled, everything it goes over', () => {
    const all = write(write([], 'marker', 0, 3, page(), 'y'), 'breath', 1);
    const { drawn } = putOn(all, page(), LYRICS);
    const v = drawn.find((d) => d.k === 'breath')!.shapes[0];
    expect(under(drawn, page(), v.x + 4, v.y + 6, true).map((m) => m.k)).toEqual(['breath']);
    expect(under(drawn, page(), 110, 52, false).map((m) => m.k).sort()).toEqual(['breath', 'marker']);
    expect(under(drawn, page(), 110, 300, true)).toEqual([]);
  });
});

describe('a mark on a bar', () => {
  it('shows every time the bar is played; one on one time only is said, not drawn, where the bar is written once', () => {
    const every: PencilMark = { id: 'e', a: 'c|0:1', k: 'hold' };
    const second: PencilMark = { id: 's', a: 'c|0:1:2', k: 'circle' };
    const once = putOn([every, second], chart(['0:0', '0:1']), '');
    expect(once.drawn.map((d) => d.src.id)).toEqual(['e']);
    expect(once.once).toBe(1);
    expect(once.lost).toEqual([]);
    const full = putOn([every, second], chart(['0:0:1', '0:1:1', '0:0:2', '0:1:2']), '');
    expect(full.drawn.filter((d) => d.src.id === 'e')).toHaveLength(2);
    expect(full.drawn.filter((d) => d.src.id === 's').map((d) => d.from)).toEqual([3]);
  });
  it('stands clear of the sign that closes its bar', () => {
    const p = chart(['0:0']);
    const x = (end?: number) => putOn([{ a: 'c|0:0', k: 'hold' }], { ...p, places: [{ ...p.places[0], end }] }, '').drawn[0].shapes[0].x;
    expect(x(20)).toBe(x() - 20);
  });
  it('with "2×" or "D.S. al Coda" under its row: on the bar itself, not on what is written under it', () => {
    const p = chart(['0:0']);
    const shape = (k: PencilMark['k'], foot: number) => putOn([{ a: 'c|0:0', k }], { ...p, places: [{ ...p.places[0], r: { ...p.places[0].r, height: 50 + foot }, foot }] }, '').drawn[0].shapes[0];
    for (const k of ['circle', 'hold', 'breath', 'stop'] as const) expect(shape(k, 18), k).toEqual(shape(k, 0));
    // The bar ends at 150: the hairpin too stays over the words under it.
    for (const k of ['louder', 'softer'] as const) expect(shape(k, 18).y + shape(k, 18).h, k).toBeLessThanOrEqual(150);
    // Words of mine go under what is printed there.
    expect(shape('text', 18).y).toBe(shape('text', 0).y + 18);
  });
});

describe('a mark on a note', () => {
  const notes = [note('n|P1|0:0|0', 10), note('n|P1|0:0|0.25', 40)];
  const mark: PencilMark = { id: 'n', a: 'n|P1|0:0|0.25', k: 'circle' };
  it('is that part’s only, and the words and the chart don’t call it lost', () => {
    expect(putOn([mark], score('P1', ['0:0'], notes), '').drawn[0]).toMatchObject({ on: 'note', from: 1 });
    expect(putOn([mark], score('P2', ['0:0'], []), '')).toMatchObject({ drawn: [], lost: [] });
    expect(putOn([mark], page(), LYRICS)).toMatchObject({ drawn: [], lost: [] });
    expect(putOn([mark], chart(['0:0']), '')).toMatchObject({ drawn: [], lost: [] });
  });
  it('its note gone, it stands on the bar and says so; its bar gone too, it is lost', () => {
    expect(putOn([mark], score('P1', ['0:0'], [notes[0]]), '')).toMatchObject({ moved: 1, lost: [], drawn: [{ on: 'place', from: 0 }] });
    expect(putOn([mark], score('P1', ['1:0'], [note('n|P1|1:0|0', 10)]), '').lost).toEqual([mark]);
  });
});

describe('the notes put over a tab, in a key it can’t be played in whole', () => {
  // The tab at y 40; in the other key its notes at 40 and the tab at 100.
  const tab = (y: number) => [0, 0.25].map((t, i) => ({ ...note(`n|P3|0:0|${t}`, 10 + i * 40), r: { left: 10 + i * 40, top: y, width: 10, height: 20 } as DOMRect, y, h: 20, lines: [y, y + 20] as [number, number], ink: [y, y + 20] as [number, number] }));
  const alone = score('P3', ['0:0'], tab(40));
  const both = score('P3', ['0:0'], [...tab(40).map((n) => ({ ...n, a: `${n.a}s0+` })), ...tab(100)]);
  const top = (m: PencilMark, p: PencilPage) => putOn([m], p, '').drawn.map((d) => [d.on, d.shapes[0]?.y ?? Math.min(...d.pts!.map((q) => q[1]))]);
  it('a mark on the tab stays on the tab', () => {
    const m: PencilMark = { a: 'n|P3|0:0|0.25', k: 'circle' };
    expect(top(m, alone)).toEqual([['note', 34]]);
    expect(top(m, both)).toEqual([['note', 94]]);
  });
  it('a mark on those notes is on the same note of the tab without them, and back on them with them', () => {
    for (const k of ['circle', 'marker', 'text'] as const) {
      const [m] = draw([], putOn([], both, ''), both, k, 0, 1, true, '');
      expect(m.a).toMatch(/s0\+$/);
      const [[on, y]] = top(m, both);
      expect(on).toBe('note');
      expect(top(m, alone), k).toEqual([['note', y]]);
      expect(putOn([m], alone, '')).toMatchObject({ lost: [], moved: 0 });
    }
    const [line] = drawOn([], both, [[8, 45], [30, 50], [58, 45]], '');
    expect(top(line, both)).toEqual([['note', 45]]);
    expect(top(line, alone)).toEqual([['note', 45]]);
  });
  it('a line around both staves is as tall as the one that is there', () => {
    const [line] = drawOn([], both, [[8, 42], [22, 42], [22, 118], [8, 118], [8, 42]], '');
    const ys = putOn([line], alone, '').drawn[0].pts!.map((q) => q[1]);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(39);
    expect(Math.max(...ys)).toBeLessThanOrEqual(61);
  });
});

it('the nearest word to a finger beside it, and none when it is far', () => {
  expect(nearest(page().places, 12, 50)).toBe(0);
  expect(nearest(page().places, 100, 300)).toBe(-1);
});

it('Undo takes back its own change only: what another device wrote meanwhile stays', () => {
  const [a, b, c, other]: PencilMark[] = ['a', 'b', 'c', 'other'].map((id) => ({ id, a: 'x|0|0', k: 'circle' }));
  const step = { before: [a, b], after: [b, c] };
  expect(undone([b, c, other], step).map((m) => m.id).sort()).toEqual(['a', 'b', 'other']);
  // A mark changed: back as it was, once.
  expect(undone([{ ...a, t: 'new' }, other], { before: [{ ...a, t: 'old' }], after: [{ ...a, t: 'new' }] })).toEqual([{ ...a, t: 'old' }, other]);
});

describe('Undo takes back only its own step, on two devices', () => {
  const a: PencilMark = { id: 'a', a: 'every boat is home|0|0', k: 'text', t: 'old' };
  const b: PencilMark = { id: 'b', a: 'every boat is home|0|1', k: 'circle' };
  const hers = { ...b, k: 'stop' as const };
  it('the eraser: what it took comes back, a mark the other one changed since stays as they left it', () => {
    expect(undone([hers], { before: [a, b], after: [b] })).toEqual([hers, a]);
  });
  it('a correction the other one corrected again stays theirs', () => {
    const theirs = { ...a, t: 'theirs' };
    expect(undone([theirs], { before: [a], after: [{ ...a, t: 'mine' }] })).toEqual([theirs]);
  });
  it('a mark I put down and they changed since is not taken away', () => {
    expect(undone([hers], { before: [], after: [b] })).toEqual([hers]);
  });
  it('read back with its keys in another order it is the same mark', () => {
    expect(undone([{ k: 'text', t: 'mine', a: a.a, id: 'a', band: true }], { before: [a], after: [{ ...a, t: 'mine' }] })).toEqual([a]);
  });
});
