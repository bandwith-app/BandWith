import { describe, expect, it } from 'vitest';
import { everyTime, numbered, onNotes, onWords, show, type Mark } from '../anchors';
const P = (xs: string[]) => numbered(xs).map((a) => ({ a }));
const notes = P(['n|P1|0:0|0', 'n|P1|0:0|0.25', 'n|P1|0:1|0', 'n|P1|0:1|0.5']), bars = P(['c|0:0', 'c|0:1']);
const m = (a: string, k = 'breath', to?: string): Mark => ({ a, k, ...(to ? { to } : {}) });
describe('where a pencil mark is held', () => {
  it('a note’s mark is on its part only; a bar’s is on all', () => {
    const all = [m('n|P1|0:0|0.25'), m('c|0:1')];
    expect(show(all, notes, bars, 'P1', ['P1', 'P4'])).toMatchObject({ held: [{ from: 1, to: 1 }], bars: [{ from: 1 }], lost: [] });
    const drums = show(all, P(['n|P4|0:0|0.25']), bars, 'P4', ['P1', 'P4']); expect(drums.held).toEqual([]); expect(drums.bars).toHaveLength(1); expect(drums.lost).toEqual([]);
    const chart = show(all, [], bars, null, []); expect(chart.held).toEqual([]); expect(chart.bars).toHaveLength(1); expect(chart.lost).toEqual([]);
  });
  it('the note is gone: on its bar; the bar or the part is gone: lost', () => {
    expect(show([m('n|P1|0:1|0.75')], notes, bars, 'P1', ['P1']).bars).toMatchObject([{ from: 1, bar: true }]);
    expect(show([m('n|P1|4:1|0'), m('n|P9|0:0|0'), m('c|7:0')], notes, bars, 'P1', ['P1']).lost).toHaveLength(3);
  });
  it('written in full: every time, or one time only', () => {
    const full = P(['n|P1|0:0|0', 'n|P1|0:1|0', 'n|P1|0:0:2|0', 'n|P1|0:1:2|0', 'n|P1|1:0|0']), fb = P(['c|0:0', 'c|0:1', 'c|0:0:2', 'c|0:1:2', 'c|1:0']);
    expect(full.map((x) => x.a)).toEqual(['n|P1|0:0:1|0', 'n|P1|0:1:1|0', 'n|P1|0:0:2|0', 'n|P1|0:1:2|0', 'n|P1|1:0|0']); expect(everyTime(full[2].a)).toBe('n|P1|0:0|0');
    expect(show([m('n|P1|0:0|0', 'louder', 'n|P1|0:1|0')], full, fb, 'P1', ['P1']).held.map((h) => [h.from, h.to])).toEqual([[0, 1], [2, 3]]);
    expect(show([m('n|P1|0:0:2|0')], full, fb, 'P1', ['P1']).held.map((h) => h.from)).toEqual([2]);
    const short = show([m('n|P1|0:0:2|0')], notes, bars, 'P1', ['P1']); expect(short.once).toHaveLength(1); expect(short.lost).toEqual([]);
  });
  it('strokes over several notes, and rubbing out', () => {
    const shown = (all: Mark[]) => show(all, notes, bars, 'P1', ['P1']).held;
    const a = onNotes<Mark>([], [], notes, 'louder', 2, 0); expect(a).toEqual([{ a: notes[0].a, k: 'louder', to: notes[2].a }]);
    const b = onNotes(a, shown(a), notes, 'softer', 2, 3); expect(b).toEqual([{ a: notes[2].a, k: 'softer', to: notes[3].a }]);
    expect(onNotes(b, shown(b), notes, 'softer', 3, 3)).toEqual([]);
    const c = onNotes<Mark>([], [], notes, 'breath', 0, 3); expect(c).toEqual([{ a: notes[3].a, k: 'breath' }]); expect(onNotes(c, shown(c), notes, 'breath', 3, 3)).toEqual([]);
    const y = onNotes<Mark>([], [], notes, 'marker', 0, 1, 'y'), v = onNotes(y, shown(y), notes, 'marker', 0, 2, 'b'); expect(v).toEqual([{ a: notes[0].a, k: 'marker', to: notes[2].a, t: 'b' }]);
  });
  it('a pull always writes: longer, never rubbed out; highlights join', () => {
    const shown = (all: Mark[]) => show(all, notes, bars, 'P1', ['P1']).held;
    const c = onNotes<Mark>([], [], notes, 'circle', 1, 1), d = onNotes(c, shown(c), notes, 'circle', 1, 3); expect(d).toEqual([{ a: notes[1].a, k: 'circle', to: notes[3].a }]);
    const y = onNotes<Mark>([], [], notes, 'marker', 0, 1, 'y'); expect(onNotes(y, shown(y), notes, 'marker', 1, 3, 'y')).toEqual([{ a: notes[0].a, k: 'marker', to: notes[3].a, t: 'y' }]);
  });
  it('over several words, and over several bars', () => {
    const w = ['a b c|0|0', 'a b c|0|1', 'a b c|0|2', 'd e|0|0'].map((a) => ({ a })), held = (all: Mark[]) => onWords(all, w).held;
    const c = onNotes<Mark>([], [], w, 'circle', 2, 1); expect(c).toEqual([{ a: w[1].a, k: 'circle', to: w[2].a }]); expect(held(c)).toMatchObject([{ from: 1, to: 2 }]);
    expect(onNotes(c, held(c), w, 'circle', 2, 2)).toEqual([]);
    const l = onNotes<Mark>([], [], w, 'louder', 0, 3); expect(onNotes(l, held(l), w, 'softer', 3, 3)).toEqual([{ a: w[3].a, k: 'softer' }]);
    expect(onWords([m(w[1].a, 'circle', 'gone|0|4'), m(w[2].a, 'circle', w[0].a), m('gone|0|0')], w)).toMatchObject({ held: [{ from: 1, to: 1 }, { from: 2, to: 2 }], lost: [{ a: 'gone|0|0' }] });
    const full = P(['c|0:0', 'c|0:1', 'c|0:0:2', 'c|0:1:2']); expect(show([m('c|0:0', 'louder', 'c|0:1')], [], full, null, []).bars.map((h) => [h.from, h.to])).toEqual([[0, 1], [2, 3]]);
  });
});
