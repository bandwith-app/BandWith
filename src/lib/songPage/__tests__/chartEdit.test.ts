// The Chart in the editor: a bar is corrected, everything the others play stays as it was.
import { describe, expect, it } from 'vitest';
import type { ChartBar, SongChart } from '@/lib/ireal';
import { unrollChart } from '@/lib/unrollChart';
import { addBar, addSection, blankChart, copySection, dropBar, dropSection, editBar, moveSection, nameSection, setBarChords, typedChords } from '../build';
import { foldChart, marksOf, sectionPlays, setPlays, toggleRoad, writtenOut, type RoadKey } from '../play';

type Bars = (string | Partial<ChartBar>)[];
const bar = (x: string | Partial<ChartBar>): ChartBar => (typeof x === 'string' ? { chords: x.split('+') } : { chords: ['C'], ...x });
const chart = (...s: [string | null, Bars][]): SongChart => ({ v: 1, source: 'ireal', title: 'x', time: '4/4', sections: s.map(([label, b]) => ({ label, bars: b.map(bar) })) });
const heard = (c: SongChart) => unrollChart(c).map((u) => u.chords.join('+')).join(' ');
const meters = (c: SongChart) => unrollChart(c).map((u) => u.time).join(' ');
const json = (x: unknown) => JSON.stringify(x);

describe('one bar corrected, the others play what they played', () => {
  it('a "same as before" bar keeps its chord when the one before it goes, moves or gets a neighbor', () => {
    const c = chart(['A', ['C', 'G', '%', 'F']], ['B', ['%', 'A-', 'D', { chords: ['%%'], span: 2 }]]);
    expect(heard(c)).toBe('C G G F F A- D A- D');
    expect(heard(dropBar(c, 0, 1))).toBe('C G F F A- D A- D');
    expect(heard(dropBar(c, 1, 1))).toBe('C G G F F D A- D');
    expect(heard(moveSection(c, 1, -1))).toBe('F A- D A- D C G G F');
    expect(heard(dropSection(c, 0))).toBe('F A- D A- D');
    const d = addBar(c, 0, 1);
    expect(heard(d)).toBe('C G G G F F A- D A- D');
    // Written over, the new bar changes nothing after it.
    expect(heard(setBarChords(d, 0, 2, ['E-']))).toBe('C G E- G F F A- D A- D');
  });
  it('a two-bar repeat written over is still two bars', () => {
    const c = chart(['A', ['C', 'G', { chords: ['%%'], span: 2 }, 'F']]);
    const d = setBarChords(c, 0, 2, ['A-']);
    expect(heard(d)).toBe('C G A- G F');
    expect(d.sections[0].bars.some((b) => b.span)).toBe(false);
  });
  it('the meter of the bars after a deleted or moved one stays', () => {
    const c = chart(['A', ['C', { time: '3/4' }, 'G']], ['B', ['F', { chords: ['D'], time: '4/4' }]]);
    expect(meters(c)).toBe('4/4 3/4 3/4 3/4 4/4');
    expect(meters(dropBar(c, 0, 1))).toBe('4/4 3/4 3/4 4/4');
    expect(meters(moveSection(c, 1, -1))).toBe('3/4 4/4 4/4 3/4 3/4');
    expect(meters(copySection(c, 1))).toBe('4/4 3/4 3/4 3/4 4/4 3/4 4/4');
  });
  it('what is added after the last bar line plays, and the line goes to the new end', () => {
    const c = chart(['A', ['C', { chords: ['G'], final: true }]]);
    for (const d of [addSection(c, 'Outro', 'F'), copySection(c, 0), addBar(c, 0, 1)]) {
      const all = d.sections.flatMap((s) => s.bars);
      expect(unrollChart(d)).toHaveLength(all.length);
      expect(all.map((b) => !!b.final)).toEqual(all.map((_, i) => i === all.length - 1));
    }
    const two = chart(['A', ['C']], ['B', [{ chords: ['G'], final: true }]]);
    expect(heard(moveSection(two, 1, -1))).toBe('G C');
    expect(dropSection(two, 1).sections[0].bars[0].final).toBe(true);
  });
  it('a repeat keeps its two ends when the bar at one of them goes', () => {
    const c = chart(['A', ['E', { chords: ['C'], repeatStart: true }, 'G', { chords: ['F'], repeatEnd: true, text: '3x' }, 'D']]);
    expect(heard(dropBar(c, 0, 1))).toBe('E G F G F G F D');
    expect(heard(dropBar(c, 0, 3))).toBe('E C G C G C G D');
    expect(heard(addBar(c, 0, 3))).toBe('E C G F F C G F F C G F F D');
    const one = chart(['A', ['E', { chords: ['C'], repeatStart: true, repeatEnd: true }, 'D']]);
    expect(heard(dropBar(one, 0, 1))).toBe('E D');
    // A 2nd ending that loses its first bar is still the 2nd ending.
    const ends = chart(['A', [{ chords: ['C'], repeatStart: true }, { chords: ['G'], ending: 1, repeatEnd: true }, { chords: ['A-'], ending: 2 }, 'F']]);
    expect(heard(dropBar(ends, 0, 2))).toBe('C G C F');
    expect(heard(dropBar(ends, 0, 1))).toBe('C C A- F');
  });
  it('a repeat over two sections closes when one of them goes; its other signs go with it', () => {
    const c = chart(['A', [{ chords: ['C'], repeatStart: true }, 'G']], ['B', ['F', { chords: ['A-'], repeatEnd: true, text: 'D.C.' }]], ['C', ['D']]);
    expect(heard(dropSection(c, 1))).toBe('C G C G D');
    expect(heard(dropSection(c, 0))).toBe('F A- F A- F A- D');
  });
  it('a copy repeats like its section, and jumps nowhere', () => {
    const c = chart(['A', [{ segno: true }]], ['B', [{ chords: ['G'], repeatStart: true }, { chords: ['D'], repeatEnd: true, text: 'solo D.S. al Fine' }]]);
    const d = copySection(c, 1);
    expect(d.sections[2].bars[1]).toEqual({ chords: ['D'], repeatEnd: true, text: 'solo' });
    expect(d.sections[2].bars[0].repeatStart).toBe(true);
  });
  it('the last section out leaves no empty chart behind', () => expect(dropSection(chart(['A', ['C']]), 0).sections).toEqual([]));
});

describe('chords typed in a bar', () => {
  const on = (chords: string[]): ChartBar => ({ chords });
  it('those already there keep the way they are stored', () => {
    expect(typedChords('Bm7♭5 G', on(['Bh7', 'E7']), true)).toEqual(['Bh7', 'G']);
    expect(typedChords('N.C. D', on(['N.C.']), true)).toEqual(['N.C.', 'D']);
    expect(typedChords('C / G', on(['C', '/']), true)).toEqual(['C', '/', 'G']);
  });
  it('takes them as a phone writes them, and says no to what is not a chord', () => {
    expect(typedChords('c  f#m', on(['%']), true)).toEqual(['C', 'F#-']);
    expect(typedChords('bb', on(['%']), true)).toEqual(['Bb']);
    expect(typedChords('nc', on(['C']), true)).toEqual(['N.C.']);
    for (const x of ['', 'ciao', 'C G F D A']) expect(typedChords(x, on(['C']), true)).toBeNull();
    // A bar that already has more keeps the right to them.
    expect(typedChords('C G F D A', on(['C', 'G', 'F', 'D', 'E']), true)).toHaveLength(5);
  });
  it('the first bar has nothing before it to repeat', () => { expect(typedChords('%', on(['C']), false)).toBeNull(); expect(typedChords('%', on(['C']), true)).toEqual(['%']); });
});

describe('signs', () => {
  const KEYS: RoadKey[] = ['start', 'end', 'one', 'two', 'last', 'segno', 'coda', 'fine', 'ds-al-coda', 'dc-al-fine'];
  const texts = [undefined, 'solo', 'Solo on AABA', 'vamp', 'D.C. al 2nd ending', 'Da Capo', 'on cue', 'x4', '3 times', 'STOP TIME', 'Fine D.S. al Coda', 'play  x 4  bars', 'to Coda', 'rit.'];
  it('one on and off again leaves the bar byte for byte', () => {
    for (const text of texts) for (const more of [{}, { final: true }, { doubleEnd: true }, { fermata: true, cue: 'Stop' }]) for (const k of KEYS) {
      const b = { chords: ['C'], ...more, ...(text ? { text } : {}) } as ChartBar;
      if (marksOf(b).some((m) => /^d[cs]/.test(m.id)) && /-al-/.test(k)) continue; // one jump at a time
      if ((k === 'coda' || k === 'fine') && marksOf(b).some((m) => m.id === `to-${k}` || m.id === k)) continue; // it was on
      if (k === 'end' && marksOf(b).some((m) => m.id === 'repeat-times')) continue; // "4x" is said by the repeat, and goes with it
      if (k === 'last' && 'final' in more) continue;
      expect([k, json(sorted(clean(toggleRoad(toggleRoad(b, k), k))))]).toEqual([k, json(sorted(b))]);
    }
  });
  it('a sign put on never rewrites what was there', () => {
    for (const text of texts.slice(1)) { const x = toggleRoad({ chords: ['C'], text }, 'segno'); expect(x.text).toBe(text); }
    expect(toggleRoad({ chords: ['C'], text: 'STOP TIME' }, 'fine').text).toBe('STOP TIME Fine');
  });
  it('a section that says 4x with no signs plays four times, and can play once', () => {
    const b = chart(['A', [{ chords: ['C'], text: '4x' }, 'G']]).sections[0].bars;
    expect(sectionPlays(b)).toBe(4);
    expect(heard({ ...chart(), sections: [{ label: 'A', bars: setPlays(b, 1) }] })).toBe('C G');
    expect(heard({ ...chart(), sections: [{ label: 'A', bars: setPlays(b, 2) }] })).toBe('C G C G');
  });
});

describe('written out in full', () => {
  it('a jump back finds the meter it had', () => {
    const c = chart(['A', ['C', 'G']], ['B', [{ chords: ['F'], time: '3/4' }, { chords: ['D'], text: 'D.C.' }]]);
    expect(meters(writtenOut(c).chart)).toBe(meters(c));
  });
});

// ── Charts as they really come: odd texts, lone signs, empty sections, meters that change ──
const clean = (x: ChartBar): ChartBar => JSON.parse(JSON.stringify(x));
const sorted = (x: object) => Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)));
function strange(seed: number): SongChart {
  let s = seed * 7919 + 13;
  const rnd = (n: number) => (s = (s * 48271) % 2147483647) % n;
  const tok = ['C', 'G', 'A-7', 'F^7', 'Bh7', 'D7b9/F#', '%', 'N.C.', 'Bb7'];
  const text = ['3x', 'D.C. al Coda', 'D.S. al Coda', 'D.S. al Fine', 'Fine', 'vamp', 'solo', 'x4', 'D.C. al 2nd ending', 'To Coda', 'End', 'on cue', '4 times'];
  const one = (): ChartBar => {
    if (!rnd(14)) return { chords: ['%%'], span: 2 };
    const b: ChartBar = { chords: Array.from({ length: rnd(6) ? 1 : 1 + rnd(5) }, () => tok[rnd(tok.length)]) };
    if (!rnd(9)) b.repeatStart = true;
    if (!rnd(9)) b.repeatEnd = true;
    if (!rnd(12)) b.ending = 1 + rnd(3);
    if (!rnd(20)) b.segno = true;
    if (!rnd(16)) b.coda = true;
    if (!rnd(9)) b.text = text[rnd(text.length)];
    if (!rnd(14)) b.time = ['3/4', '4/4', '6/8', '2/4'][rnd(4)];
    if (!rnd(15)) b.fermata = true;
    if (!rnd(15)) b.cue = 'Stop';
    if (!rnd(18)) b.doubleEnd = true;
    if (!rnd(30)) b.final = true;
    if (!rnd(40)) b.chords = [];
    return b;
  };
  return { v: 1, source: 'ireal', title: 'Odd', ...(rnd(3) ? { time: '4/4' } : {}), sections: Array.from({ length: 1 + rnd(6) }, (_, i) => ({ label: rnd(5) ? ['A', 'Verse 1', 'Verse 2', 'Chorus', 'Coda'][rnd(5)] : null, bars: Array.from({ length: rnd(12) ? 1 + rnd(8) : i ? 0 : 1 }, one) })) };
}
const RUNS = 1500;
describe(`${RUNS} strange charts`, () => {
  it('one bar rewritten: every other bar is byte for byte what it was', () => {
    for (let n = 0; n < RUNS; n++) {
      const c = strange(n), was = json(c);
      const at = c.sections.flatMap((s, i) => s.bars.flatMap((b, j) => (b.chords[0] === '%%' ? [] : [[i, j]])))[n % 5];
      if (!at) continue;
      const d = setBarChords(c, at[0], at[1], ['E-']);
      const e = editBar(c, at[0], at[1], (b) => toggleRoad(b, 'segno'));
      expect(json(c)).toBe(was);
      for (const x of [d, e]) c.sections.forEach((s, i) => s.bars.forEach((b, j) => { if (i !== at[0] || j !== at[1]) expect(json(x.sections[i].bars[j])).toBe(json(b)); }));
      expect(json({ ...d.sections[at[0]].bars[at[1]], chords: 0 })).toBe(json({ ...c.sections[at[0]].bars[at[1]], chords: 0 }));
    }
  });
  it('sections and bars moved, copied, taken out: the bars that stay sound and count the same', () => {
    // Bars with a name of their own (the cue), heard as written, repeats aside.
    const flat = (c: SongChart) => {
      let time = c.time ?? '4/4';
      const h: string[][] = [];
      const out = new Map<string, string>();
      for (const s of c.sections) for (const b of s.bars) {
        time = b.time ?? time;
        const now = b.chords.join() === '%' ? [h[h.length - 1] ?? []] : b.chords.join() === '%%' ? [h[h.length - 2] ?? h[h.length - 1] ?? [], h[h.length - 1] ?? []] : [b.chords];
        h.push(...now);
        if (b.cue) out.set(b.cue, `${now[0].join('+')} ${time}`);
      }
      return out;
    };
    for (let n = 0; n < RUNS; n++) {
      const c = strange(n);
      let k = 0;
      for (const s of c.sections) for (const b of s.bars) b.cue = `b${k++}`;
      const was = flat(c), i = n % c.sections.length, j = n % Math.max(1, c.sections[i].bars.length);
      const all = [moveSection(c, i, 1), moveSection(c, i, -1), dropSection(c, i), addSection(c, 'Outro'), nameSection(c, i, 'Solo'), ...(c.sections[i].bars.length ? [dropBar(c, i, j), addBar(c, i, j)] : [])];
      for (const d of all) for (const [name, x] of flat(d)) expect([n, name, x]).toEqual([n, name, was.get(name)]);
    }
  });
  it('repeats are proposed only when they play exactly the same', () => {
    let n = 0;
    for (let k = 0; k < RUNS; k++) {
      const c = strange(k), full = writtenOut(c).chart;
      const same = (a: SongChart, b: SongChart) => expect(unrollChart(a).map((u) => [u.chords, u.time, !!u.hold])).toEqual(unrollChart(b).map((u) => [u.chords, u.time, !!u.hold]));
      for (const x of [c, full]) { const f = foldChart(x); if (f) { n++; same(f, x); } }
    }
    expect(n).toBeGreaterThan(100);
  });
  it('a new chart starts from what the song says', () => expect(blankChart({ title: 'x', key: 'F#m', bpm: 90, time_signature: '6/8' })).toMatchObject({ key: 'F#-', time: '6/8', bpm: 90, made: true }));
});
