// The tab in another key: whole chords in one hand, and an honest "?" where the strings can't.
import { beforeAll, describe, expect, it } from 'vitest';
import { placeTab, playable, shapeFor, tabWithNotes, type Fretted, type Neck, type TabGaps } from '../frets';
import { renderWithRests } from '../rests';
import { play, rest, tabFile, type Bar, type Opts } from './tabFile';

const GUITAR: Neck = { open: [52, 47, 43, 38, 33, 28], frets: 24 };
type Lib = typeof import('opensheetmusicdisplay');
let lib: Lib;
beforeAll(async () => {
  HTMLCanvasElement.prototype.getContext = (() => ({ font: '', measureText: (t: string) => ({ width: t.length * 8 }) })) as never;
  (SVGElement.prototype as unknown as { getBBox: () => object }).getBBox = function (this: SVGElement) { return { x: 0, y: 0, width: (this.textContent ?? '').length * 8, height: 12 }; };
  lib = await import('opensheetmusicdisplay');
});

/** What the engraver writes on the strings in this key, chord by chord, from the lowest string. */
async function drawn(bars: Bar[], by: number | number[], opts: Opts = {}, place: typeof placeTab | null = placeTab, edit = (xml: string) => xml) {
  const o = new lib.OpenSheetMusicDisplay(document.createElement('div'), { backend: 'svg', autoResize: false });
  o.TransposeCalculator = new lib.TransposeCalculator();
  await o.load(edit(tabFile(bars, opts)));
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
  // The voices at one moment, each its own row in the file, are one hand's.
  return { shapes, gaps: gaps && { lighter: gaps.lighter, none: gaps.none }, bare: gaps?.bare };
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
    expect(await drawn([play('0 x x x x x', '3 x x x x x')], -2)).toMatchObject({ shapes: ['? x x x x x', '1 x x x x x'], gaps: { lighter: 0, none: 1 } });
    expect(await drawn([play('0 x x x', '1 x x x', '3 x x x', 'x 0 x x')], -2, { on: 'bass' })).toMatchObject({ shapes: ['? x x x', '? x x x', '1 x x x', '3 x x x'], gaps: { lighter: 0, none: 2 } });
  });
  it('a melody that runs out of a string goes on on the next', async () => {
    expect((await drawn([play('x x x x x 3', 'x x x x x 1', 'x x x x x 0', 'x x x x 3 x')], -2)).shapes).toEqual(['x x x x x 1', 'x x x x 4 x', 'x x x x 3 x', 'x x x x 1 x']);
  });
  it('a hammer-on and a slide stay on one string', async () => {
    const way = (tag: string) => (_: number, k: number) => `<${tag} type="${k ? 'stop' : 'start'}" number="1"/>`;
    const bar = [play('x x x 0 x x', 'x x x 2 x x')];
    for (const opts of [{ how: way('hammer-on') }, { also: way('slide') }]) expect((await drawn(bar, -2, opts)).shapes).toEqual(['x x 3 x x x', 'x x 5 x x x']);
  });
  it('a run of hundreds of hammer-ons is followed once, not once per note', async () => {
    const way = (tag: string) => (bar: number, k: number) => `${bar || k ? `<${tag} type="stop"/>` : ''}<${tag} type="start"/>`;
    const run = Array.from({ length: 25 }, () => play(...Array.from({ length: 16 }, (_, i) => (i % 2 ? 'x x x 2 x x' : 'x x x 0 x x'))));
    let took = 0;
    const timed: typeof placeTab = (...a) => { const from = performance.now(); const gaps = placeTab(...a); took = performance.now() - from; return gaps; };
    const { shapes } = await drawn(run, -2, { how: way('hammer-on') }, timed);
    expect(new Set(shapes)).toEqual(new Set(['x x 3 x x x', 'x x 5 x x x']));
    // It was 14 s; a slow machine is given room.
    expect(took).toBeLessThan(1500);
  });
  it('a note held or slid into a chord starts on the string that chord needs', async () => {
    const on = (s: number, tag: string) => (_: number, k: number, string: number) => (string === s ? `<${tag} type="${k ? 'stop' : 'start'}"${tag === 'slide' ? ' number="1"' : ''}/>` : '');
    const held = await drawn([play('x x 3 x x x', FMAJ7)], -2, { also: on(2, 'tied') });
    expect(held).toMatchObject({ shapes: ['x 6 x x x x', 'x 6 5 3 3 x'], gaps: { lighter: 0, none: 0 } });
    for (const [first, then, by, s, tag] of [['x x x x 2 x', 'x 0 2 0 2 0', -1, 4, 'tied'], ['x x x 2 x x', 'x 0 2 2 2 0', -2, 3, 'slide']] as const) {
      const { shapes, gaps } = await drawn([play(first, then)], by, { also: on(s, tag) });
      const alone = await drawn([play(then)], by);
      expect(gaps, shapes.join(' | ')).toEqual(alone.gaps);
      expect(pitches(shapes[1])).toEqual(pitches(alone.shapes[0]));
    }
  });
  it('a note held between two chords as full: on the string that costs neither a note', async () => {
    const also = (_: number, k: number, string: number) => (string === 3 ? `<tied type="${k ? 'stop' : 'start'}"/>` : '');
    const { gaps } = await drawn([play('x x 0 2 3 2', 'x x 0 2 3 1')], -2, { also });
    const alone = await drawn([play('x x 0 2 3 2'), play('x x 0 2 3 1')], -2);
    expect(gaps).toEqual(alone.gaps);
  });
  it('strings the file doesn’t tune are read from its notes: ? where there is no fret, never another octave', async () => {
    const low = [play('0 x x x x x', '3 x x x x x'), play(FMAJ7)];
    for (const tuned of [0, 1, 3]) expect(await drawn(low, -2, { tuned })).toMatchObject({ shapes: ['? x x x x x', '1 x x x x x', 'x 6 5 3 3 x'], gaps: { lighter: 0, none: 1 } });
    // Low string down to D, and nothing in the file says so.
    const dropped = await drawn([play('4 x x x x x', 'x 0 x x x x'), play(FMAJ7)], -2, { tuned: 0, open: [38, 45, 50, 55, 59, 64] });
    expect(dropped.shapes.slice(0, 2)).toEqual(['2 x x x x x', '5 x x x x x']);
  });
  it('a tuning with a gap: the string it leaves out is read from the notes too', async () => {
    const bars = [play(FMAJ7, DM7), play(E7, AM)];
    const whole = await drawn(bars, -2);
    for (const capo of [undefined, 2]) for (const gone of [1, 3, 6]) {
      const gap = (xml: string) => xml.replace(new RegExp(`<staff-tuning line="${gone}">.*?</staff-tuning>`), '');
      expect(await drawn(bars, -2, { capo }, placeTab, gap), `line ${gone}`).toMatchObject({ shapes: whole.shapes, gaps: whole.gaps });
    }
    const only = (xml: string) => xml.replace(/<staff-tuning line="[1-5]">.*?<\/staff-tuning>/g, '');
    expect(await drawn(bars, -2, {}, placeTab, only)).toMatchObject({ shapes: whole.shapes, gaps: whole.gaps });
  });
  it('a harmonic doesn’t tell how its string is tuned', async () => {
    // Fret 7 of string 4, written where it sounds: an octave over the fretted note.
    const file = [play('x x 7 x x x'), play('x x x 0 0 0', 'x x x 0 1 0')];
    const how = (bar: number) => (bar ? '' : '<harmonic><natural/><sounding-pitch/></harmonic>');
    const sounds = (xml: string) => xml.replace(/<step>A<\/step><octave>3<\/octave>/g, '<step>A</step><octave>4</octave>');
    const tuned = await drawn(file, -2, { how }, placeTab, sounds);
    expect((await drawn(file, -2, { how, tuned: 0 }, placeTab, sounds)).shapes.slice(1)).toEqual(tuned.shapes.slice(1));
  });
  it('a muted string has no key: it stays, and counts for nothing', async () => {
    const strum = 'm0 m0 m0 m0 m0 m0';
    const { shapes, gaps } = await drawn([play(strum, 'm0 x x x x x'), play('m0 m0 m0 x x x', 'm0 3 2 0 1 0')], -2);
    expect(shapes.slice(0, 3)).toEqual(['0 0 0 0 0 0', '0 x x x x x', '0 0 0 x x x']);
    expect(shapes[3]).toBe('6 5 3 3 3 0');
    expect(gaps).toEqual({ lighter: 0, none: 0 });
  });
  it('two voices on one string are one finger', async () => {
    const bars = [play('x x x x x 0')];
    expect((await drawn(bars, -2, { tabOnly: true, under: bars })).gaps).toEqual({ lighter: 0, none: 0 });
  });
});

describe('what was right stays as it was', () => {
  it('up a tone: the same shape along the neck, as the engraver has it', async () => {
    const bars = [play(FMAJ7, DM7), play(E7, AM), play(C, G), play(E, '0 x x x x x')];
    const ours = await drawn(bars, 2);
    expect(ours.shapes).toEqual((await drawn(bars, 2, {}, null)).shapes);
    expect(ours.gaps).toEqual({ lighter: 0, none: 0 });
  });
  it('up, shapes with open strings and two voices too: the player’s own, however far they go', async () => {
    const all = ['0 x 6 6 0 0', 'x 0 7 6 5 0', '0 7 9 9 0 0', '0 2 2 4 0 0', 'x x 0 7 7 7', '0 2 2 1 0 0'];
    for (const by of [1, 2, 4]) {
      const ours = await drawn(all.map((c) => play(c)), by);
      expect(ours.shapes).toEqual(all.map((c) => c.split(' ').map((f) => (f === 'x' ? f : `${Number(f) + by}`)).join(' ')));
      expect(ours.gaps).toEqual({ lighter: 0, none: 0 });
    }
    const [tune, bass] = [[play('x x x x x 5', 'x x x x x 7', 'x x x x x 8', 'x x x x x 10')], [play('x 0 x x x x')]];
    const two = { tabOnly: true, under: bass };
    expect((await drawn(tune, 2, two)).shapes).toEqual((await drawn(tune, 2, two, null)).shapes);
  });
  it('the same drawing, mark by mark: its own key, up, with a capo, and a part with no tab in any key', async () => {
    const bars = [play(FMAJ7, DM7), play(E7, AM), play('3 x x x x x', 'x x x x x 5'), play(G, E)];
    const picture = async (file: string, by: number, ours: boolean) => {
      const box = document.createElement('div');
      for (const w of ['clientWidth', 'offsetWidth']) Object.defineProperty(box, w, { value: 700 });
      const o = new lib.OpenSheetMusicDisplay(box, { backend: 'svg', autoResize: false, drawingParameters: 'compact', autoGenerateMultipleRestMeasuresFromRestMeasures: true });
      o.TransposeCalculator = new lib.TransposeCalculator();
      await o.load(file);
      o.Sheet.Transpose = by;
      if (ours) placeTab(o.Sheet, lib);
      o.updateGraphic();
      if (ours) renderWithRests(o); else o.render();
      // The engraver numbers its groups as it goes.
      return box.innerHTML.replace(/ id="[^"]*"/g, '');
    };
    const plain = tabFile([play('0 x x x x x', FMAJ7), ...Array(8).fill({ shapes: null }), play(G)]).replace(/<sign>TAB<\/sign>/, '<sign>G</sign>').replace(/<staff-details.*?<\/staff-details>|<notations>.*?<\/notations>/g, '');
    const cases: [string, number[]][] = [[tabFile(bars), [0, 1, 2, 5]], [tabFile(bars, { capo: 2 }), [0, 2]], [tabFile(bars, { tabOnly: true }), [0, 3]], [plain, [-3, -2, 0, 2]]];
    for (const [i, [file, keys]] of cases.entries()) for (const by of keys) {
      const own = await picture(file, by, false);
      expect(own.length).toBeGreaterThan(2000);
      expect((await picture(file, by, true)) === own, `file ${i}, key ${by}`).toBe(true);
    }
  });
  it('back in its own key: the file’s own frets', async () => {
    const bars = [play(FMAJ7, G), play('0 x x x x x', E)];
    expect(await drawn(bars, [-2, 0])).toMatchObject({ shapes: [FMAJ7, G, '0 x x x x x', E], gaps: { lighter: 0, none: 0 } });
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

describe('a part with nothing but its tab: its notes over it', () => {
  const low = [play('0 x x x x x')];
  it('is named when it has a ?; one with a staff of notes is not', async () => {
    expect((await drawn(low, -2, { tabOnly: true })).bare).toEqual(['P1']);
    expect((await drawn(low, -2)).bare).toEqual([]);
    expect((await drawn(low, 0, { tabOnly: true })).bare).toEqual([]);
  });
  it('the same tab as alone, bar by bar, and over it the same notes at the same time: chords, two voices, rests', async () => {
    const bars = [play(FMAJ7, '0 x x x x x'), ...rest(1, 'Bridge'), play(G, DM7), play('x x x x 1 0')];
    const under = [play('x 0 x x x x'), play('x x 2 x x x', 'x x 0 x x x'), { shapes: null }, play('0 x x x x x')];
    for (const opts of [{ tabOnly: true }, { tabOnly: true, under }] as Opts[]) for (const by of [-3, -1, 0, 2]) {
      const alone = await drawn(bars, by, opts);
      const o = new lib.OpenSheetMusicDisplay(document.createElement('div'), { backend: 'svg', autoResize: false });
      o.TransposeCalculator = new lib.TransposeCalculator();
      await o.load(tabWithNotes(tabFile(bars, opts), ['P1']));
      o.Sheet.Transpose = by;
      const gaps = placeTab(o.Sheet, lib, 24, ['P1']);
      o.updateGraphic();
      expect(gaps).toEqual({ ...alone.gaps, bare: alone.bare });
      const staves = o.Sheet.Instruments[0].Staves;
      expect(staves.map((s) => s.isTab)).toEqual([false, true]);
      const at = (tab: boolean) => o.Sheet.SourceMeasures.map((m) => m.VerticalSourceStaffEntryContainers.flatMap((c) => c.StaffEntries.filter((e) => e?.ParentStaff.isTab === tab).flatMap((e) => e.VoiceEntries.flatMap((v) => v.Notes.map((n) => `${c.Timestamp.RealValue} ${n.isRest() ? 'rest' : n.halfTone} ${n.Length.RealValue}`)))).sort());
      expect(at(false)).toEqual(at(true));
      expect(at(true).flat().filter((n) => !n.includes('rest'))).toHaveLength([...bars, ...(opts.under ?? [])].flatMap((b) => b.shapes ?? []).join(' ').split(' ').filter((f) => f !== 'x').length);
    }
  });
  it('its notes take the instrument’s clef, and no strings', () => {
    const both = tabWithNotes(tabFile(low, { tabOnly: true }), ['P1']);
    expect(both).toContain('<clef number="1"><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef><clef number="2"><sign>TAB</sign>');
    expect(both).toContain('<staff-details number="2">');
    expect(both.match(/<fret>/g)).toHaveLength(1);
  });
  it('every time the clef comes back, and only in the parts asked for', () => {
    const again = '<attributes><clef><sign>TAB</sign><line>5</line></clef></attributes>';
    const bass = tabFile([play('0 x x x'), play('1 x x x')], { tabOnly: true, on: 'bass' }).replace('<measure number="2">', (m) => m + again);
    expect(tabWithNotes(bass, ['P1']).match(/<sign>F</g)).toHaveLength(2);
    expect(tabWithNotes(bass, ['P2'])).toBe(bass);
  });
  it('written an octave up in the file: read as it is', () => {
    const up = tabFile(low, { tabOnly: true }).replace('<clef>', '<transpose><chromatic>0</chromatic><octave-change>-1</octave-change></transpose><clef>');
    expect(tabWithNotes(up, ['P1'])).not.toContain('clef-octave-change');
  });
});
it('a damaged file’s string number, thirty million, holds nothing up', async () => {
  for (const edit of [(x: string) => x.replace('<string>4</string>', '<string>30000000</string>'), (x: string) => x.replace('<staff-tuning line="1">', '<staff-tuning line="30000000">')]) {
    const o = new lib.OpenSheetMusicDisplay(document.createElement('div'), { backend: 'svg', autoResize: false });
    await o.load(edit(tabFile([play(FMAJ7), play(AM)])));
    o.Sheet.Transpose = -2;
    const from = performance.now();
    placeTab(o.Sheet, lib);
    expect(performance.now() - from).toBeLessThan(300);
  }
});
describe('a banjo’s short string', () => {
  const banjo: Neck = { open: [62, 59, 55, 50, 67], frets: 22, short: 5 };
  it('is played open, or past its first five frets: never where it isn’t', () => {
    for (let by = -5; by <= 7; by++) for (const shape of [[{ string: 5, fret: 0 }], [{ string: 5, fret: 0 }, { string: 1, fret: 0 }], [{ string: 1, fret: 5 }], [{ string: 1, fret: 7 }, { string: 2, fret: 8 }], [{ string: 5, fret: 7 }]]) {
      for (const p of shapeFor(shape, by, banjo)) if (p?.string === 5) expect(p.fret === 0 || p.fret > 5, `${JSON.stringify(shape)} by ${by}`).toBe(true);
    }
  });
  it('its open note goes on another string, its fretted one stays', () => {
    for (const by of [-2, 2]) {
      const [p] = shapeFor([{ string: 5, fret: 0 }], by, banjo);
      expect(p!.string).toBeLessThan(5);
      expect(banjo.open[p!.string - 1] + p!.fret).toBe(67 + by);
    }
    expect(shapeFor([{ string: 5, fret: 9 }], -2, banjo)).toEqual([{ string: 5, fret: 7 }]);
  });
  it('its fretted notes go down to the open string, and to the others when it has no more', () => {
    expect(shapeFor([{ string: 5, fret: 7 }], -2, banjo)).toEqual([{ string: 5, fret: 0 }]);
    expect(shapeFor([{ string: 5, fret: 9 }], -5, banjo)).toEqual([{ string: 1, fret: 4 }]);
    for (let fret = 6; fret <= 12; fret++) for (let by = -12; by <= 5; by++) {
      const [p] = shapeFor([{ string: 5, fret }], by, banjo);
      const pitch = 67 + fret - 5 + by;
      expect(p && banjo.open[p.string - 1] + (p.string === 5 && p.fret ? p.fret - 5 : p.fret), `fret ${fret} by ${by}`).toBe(pitch);
    }
  });
  it('is known from the file’s tuning', async () => {
    const { shapes } = await drawn([play('0 x x x x'), play('0 0 0 0 0')], 2, { tabOnly: true, open: [67, 50, 55, 59, 62] });
    expect(shapes.map((s) => s.split(' ')[1])).toEqual(['x', 'x']);
  });
});
