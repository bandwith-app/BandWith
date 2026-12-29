// The tab in another key: whole chords in one hand, and an honest "?" where the strings can't.
import { beforeAll, describe, expect, it } from 'vitest';
import { onlyTab, placeTab, playable, shapeFor, tabAsNotes, type Fretted, type Neck, type TabGaps } from '../frets';
import { play, tabFile, type Bar, type Opts } from './tabFile';

const GUITAR: Neck = { open: [52, 47, 43, 38, 33, 28], frets: 24 };
type Lib = typeof import('opensheetmusicdisplay');
let lib: Lib;
beforeAll(async () => {
  HTMLCanvasElement.prototype.getContext = (() => ({ font: '', measureText: (t: string) => ({ width: t.length * 8 }) })) as never;
  lib = await import('opensheetmusicdisplay');
});

/** What the engraver writes on the strings in this key, chord by chord, from the lowest string. */
async function drawn(bars: Bar[], by: number | number[], opts: Opts = {}, place: typeof placeTab | null = placeTab) {
  const o = new lib.OpenSheetMusicDisplay(document.createElement('div'), { backend: 'svg', autoResize: false });
  o.TransposeCalculator = new lib.TransposeCalculator();
  await o.load(tabFile(bars, opts));
  const strings = opts.on === 'bass' ? 4 : 6;
  let gaps: TabGaps | undefined;
  for (const b of [by].flat()) {
    o.Sheet.Transpose = b;
    gaps = place?.(o.Sheet, lib);
    o.updateGraphic();
  }
  const shapes = o.Sheet.SourceMeasures.flatMap((m) => m.VerticalSourceStaffEntryContainers.flatMap((c) => c.StaffEntries.filter((e) => e?.ParentStaff.isTab)))
    .map((e) => e.VoiceEntries.flatMap((v) => v.Notes) as import('opensheetmusicdisplay').TabNote[]).filter((ns) => ns.some((n) => !n.isRest()))
    .map((ns) => { const row = Array<string>(strings).fill('x'); ns.forEach((n) => { if (n.FretVisible) row[strings - n.DisplayedStringNumberTab] = `${n.DisplayedFretNumber}`; }); return row.join(' '); });
  return { shapes, gaps };
}
const pitches = (shape: string) => shape.split(' ').flatMap((f, i) => (f === 'x' ? [] : [[28, 33, 38, 43, 47, 52][i] + Number(f)])).sort((a, b) => a - b);
const hand = (shape: string): Fretted[] => shape.split(' ').flatMap((f, i) => (f === 'x' ? [] : [{ string: 6 - i, fret: Number(f) }]));

const FMAJ7 = 'x x 3 2 1 0', DM7 = 'x x 0 2 1 1', E7 = 'x x 2 1 3 0', AM = 'x 0 2 2 1 0', C = 'x 3 2 0 1 0', G = '3 2 0 0 0 3', E = '0 2 2 1 0 0';

describe('a guitar tab in a lower key', () => {
  it('is out of any hand when the engraver is left alone', async () => {
    const { shapes } = await drawn([play(FMAJ7, DM7), play(E7, AM)], -2, {}, null);
    expect(shapes.filter((s) => !playable(hand(s))).length).toBeGreaterThan(2);
  });
  it('keeps every chord in one hand, with the same notes', async () => {
    const { shapes, gaps } = await drawn([play(FMAJ7, DM7), play(E7, AM), play(C, C)], -2);
    expect(shapes).toEqual(['x 6 5 3 3 x', 'x 3 5 3 4 x', 'x 5 4 5 3 x', '3 5 5 3 3 x', '6 5 3 3 3 x', '6 5 3 3 3 x']);
    [FMAJ7, DM7, E7, AM, C, C].forEach((was, i) => expect(pitches(shapes[i])).toEqual(pitches(was).map((p) => p - 2)));
    expect(gaps).toEqual({ lighter: 0, none: 0 });
  });
  it('in every key: one hand, and only notes of the chord, the top one always', async () => {
    const all = [FMAJ7, DM7, E7, AM, C, G, E, 'x x 0 2 3 2', 'x 2 1 2 0 2', '1 3 3 2 1 1'];
    for (const by of [-6, -5, -4, -3, -2, -1]) {
      const { shapes } = await drawn(all.map((c) => play(c)), by);
      shapes.forEach((s, i) => {
        if (s.includes('?')) return;
        expect(playable(hand(s)), `${all[i]} by ${by}: ${s}`).toBe(true);
        const want = pitches(all[i]).map((p) => p + by), got = pitches(s);
        expect(want, `${all[i]} by ${by}: ${s}`).toEqual(expect.arrayContaining(got));
        expect(new Set(got.map((p) => p % 12))).toEqual(new Set(want.map((p) => p % 12)));
        expect(Math.max(...got)).toBe(Math.max(...want));
      });
    }
  });
  it('leaves out a note the chord has twice, and counts it', async () => {
    const { shapes, gaps } = await drawn([play(G, E)], -2);
    expect(shapes).toEqual(['1 3 3 2 x 1', '5 5 4 2 3 x']);
    expect(gaps).toEqual({ lighter: 2, none: 0 });
  });
  it('says ? where the strings have no such note, never another octave', async () => {
    expect(await drawn([play('0 x x x x x', '3 x x x x x')], -2)).toEqual({ shapes: ['? x x x x x', '1 x x x x x'], gaps: { lighter: 0, none: 1 } });
    expect(await drawn([play('0 x x x', '1 x x x', '3 x x x', 'x 0 x x')], -2, { on: 'bass' })).toEqual({ shapes: ['? x x x', '? x x x', '1 x x x', '3 x x x'], gaps: { lighter: 0, none: 2 } });
  });
  it('a melody that runs out of a string goes on on the next', async () => {
    expect((await drawn([play('x x x x x 3', 'x x x x x 1', 'x x x x x 0', 'x x x x 3 x')], -2)).shapes).toEqual(['x x x x x 1', 'x x x x 4 x', 'x x x x 3 x', 'x x x x 1 x']);
  });
  it('a hammer-on stays on one string', async () => {
    const also = (_: number, k: number) => `<slur type="${k ? 'stop' : 'start'}" number="1"/><slide type="${k ? 'stop' : 'start'}" number="1"/>`;
    expect((await drawn([play('x x x 0 x x', 'x x x 2 x x')], -2, { also })).shapes).toEqual(['x x 3 x x x', 'x x 5 x x x']);
  });
});

describe('what was right stays as it was', () => {
  it('up a tone: the same shape along the neck, as the engraver has it', async () => {
    const bars = [play(FMAJ7, DM7), play(E7, AM), play(C, G), play(E, '0 x x x x x')];
    const ours = await drawn(bars, 2);
    expect(ours.shapes).toEqual((await drawn(bars, 2, {}, null)).shapes);
    expect(ours.gaps).toEqual({ lighter: 0, none: 0 });
  });
  it('back in its own key: the file’s own frets', async () => {
    const bars = [play(FMAJ7, G), play('0 x x x x x', E)];
    expect(await drawn(bars, [-2, 0])).toEqual({ shapes: [FMAJ7, G, '0 x x x x x', E], gaps: { lighter: 0, none: 0 } });
  });
  it('a shape only the file calls playable is moved, not judged', () => {
    const wide: Fretted[] = [{ string: 5, fret: 3 }, { string: 3, fret: 10 }];
    expect(playable(wide)).toBe(false);
    expect(shapeFor(wide, -2, GUITAR)).toEqual([{ string: 5, fret: 1 }, { string: 3, fret: 8 }]);
  });
});

it('a note goes round what still rings under it', () => {
  const low: Fretted = { string: 3, fret: 0 };
  expect(shapeFor([low], -2, GUITAR, [{ string: 5, fret: 1 }])).toEqual([{ string: 4, fret: 3 }]);
  expect(shapeFor([low], -2, GUITAR, [{ string: 4, fret: 5 }])).toEqual([{ string: 5, fret: 8 }]);
});

it('one hand: four frets low on the neck, a bar across the strings, four fingers', () => {
  expect(playable(hand('1 3 3 2 1 1'))).toBe(true);
  expect(playable(hand('x 1 0 3 13 x'))).toBe(false);
  expect(playable(hand('x 1 5 x x x'))).toBe(false);
  expect(playable(hand('1 2 3 4 1 1'))).toBe(true);
  expect(playable(hand('1 2 3 4 0 1'))).toBe(false);
});

it('a part with nothing but its tab can be written as notes', () => {
  const tab = tabFile([play('0 x x x x x')], { tabOnly: true });
  expect(onlyTab(tab)).toBe(true);
  expect(onlyTab(tabFile([play('0 x x x x x')]))).toBe(false);
  const notes = tabAsNotes(tab);
  expect(notes).toContain('<sign>G</sign>');
  expect(notes).not.toMatch(/TAB|<fret>|staff-details/);
  expect(tabAsNotes(tabFile([play('0 x x x')], { tabOnly: true, on: 'bass' }))).toContain('<sign>F</sign>');
});
