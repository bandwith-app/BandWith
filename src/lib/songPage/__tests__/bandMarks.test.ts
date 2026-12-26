import { describe, expect, it } from 'vitest';
import type { SongChart } from '@/lib/ireal';
import { asBandMarks, barsOf, keepBars, marksToStore, mergeMarks, moveChart, openMarks, sameMarks, signsNow, takeMarks, touchedMarks, withSigns, type BandMarks } from '../bandMarks';
import type { Sign } from '../bandSigns';
import barCases from '../../../../supabase/tests/fixtures/marks-bars.json?raw';
import takeCases from '../../../../supabase/tests/fixtures/marks-take.json?raw';

const WORDS = '# Verse 1\n[C]Paper lamps on [G]Lantern Street\n[C]Playing half of [D]every song\n\n# Chorus\n[F]Hold on [G]to me\n\n# Verse 2\nRain along the platform';
const bars = (n: number, on: Record<number, object> = {}) => Array.from({ length: n }, (_, i) => ({ chords: ['C'], ...on[i] }));
const chart = (sections: unknown[]) => ({ v: 1, source: 'ireal', title: 'x', sections }) as SongChart;
const SIGNS: Sign[] = [{ l: 0, w: -1, t: 'Guitar only' }, { l: 1, w: 1, t: 'Stop' }, { l: 2, w: 3, t: 'Build', hold: true }, { l: 6, w: 3, t: 'Soft' }];
const marks = (signs = SIGNS, more: BandMarks = {}) => withSigns(more, WORDS, signs)!;

describe('taking the band’s words (333: the same cases run in song_band_marks_take.pglite.mjs)', () => {
  const cases = JSON.parse(takeCases) as { name: string; sameWords: boolean; touched: boolean; base: BandMarks | null; mine: BandMarks | null; band: BandMarks | null; out: BandMarks | null }[];
  it.each(cases)('$name', ({ base, mine, band, out, sameWords, touched }) => {
    expect(takeMarks(base, mine, band, sameWords)).toEqual(out);
    expect(touchedMarks(base, mine, sameWords)).toBe(touched);
    // Taken again, nothing changes.
    expect(takeMarks(band, out, band, true)).toEqual(out);
  });
  it('mine is still on its word when the band wrote one more in that line', () => {
    const was = withSigns(null, 'Harbor lights on the water', [{ l: 0, w: 1, t: 'Stop' }]);
    const mine = withSigns(null, 'Harbor lights on the water', [{ l: 0, w: 1, t: 'My own' }]);
    const words = 'Before it all\nHarbor lights shine on the water';
    const band = withSigns(null, words, [{ l: 1, w: 1, t: 'Stop' }]);
    expect(signsNow(takeMarks(was, mine, band, true), words)).toEqual({ signs: [{ l: 1, w: 1, t: 'My own' }], lost: [] });
  });
});

describe('the signs on the words', () => {
  it('saved with their anchors, read back where they were', () => {
    expect(marks().signs![1]).toEqual({ a: 'paper lamps on lantern street|0|1', w: 'lamps', l: 1, t: 'Stop' });
    expect(signsNow(marks(), WORDS)).toEqual({ signs: SIGNS, lost: [] });
  });
  it('opened and saved with nothing changed: the same marks', () => {
    const m = marks(SIGNS, { names: { v2: 'Theo' } });
    expect(sameMarks(marksToStore(m, WORDS, null), m)).toBe(true);
    // And what reached the database as something else, a list in place of an object, is nothing.
    expect(asBandMarks(JSON.parse(JSON.stringify(m)))).toEqual(m);
    for (const odd of [null, [], 'x', 3, {}, { signs: 'x', names: { v2: ' ' } }, { signs: [{ t: 'Stop' }, null, { a: 'x|0|0' }] }]) expect(asBandMarks(odd)).toBeNull();
  });
  it('what a later app writes there is kept', () => expect(asBandMarks({ dynamics: [1], names: { v2: 'Theo' } })).toEqual({ dynamics: [1], names: { v2: 'Theo' } }));
  it('one whose word is gone is kept, and not shown', () => {
    const gone = WORDS.replace('Rain along the platform', 'Trains that never leave');
    const r = signsNow(marks(), gone);
    expect(r.signs).toEqual(SIGNS.slice(0, 3));
    expect(r.lost.map((x) => x.t)).toEqual(['Soft']);
    expect(marksToStore(marks(), gone, null)!.signs!.map((x) => x.t)).toEqual(['Guitar only', 'Stop', 'Build', 'Soft']);
    // The line comes back (Undo, a proposal turned down): so does the sign.
    expect(signsNow(marksToStore(marks(), gone, null), WORDS).signs).toEqual(SIGNS);
  });
  it('two brought to one word: a hold joins the other, a second word doesn’t', () => {
    const twice = '# A\nOh my\n\n# B\nOh my';
    const once = '# A\nOh my';
    const two = (a: Partial<Sign>, b: Partial<Sign>) => signsNow(withSigns(null, twice, [{ l: 1, w: 0, ...a }, { l: 3, w: 0, ...b }]), once);
    expect(two({ t: 'Stop' }, { hold: true })).toEqual({ signs: [{ l: 1, w: 0, t: 'Stop', hold: true }], lost: [] });
    expect(two({ t: 'Stop' }, { t: 'Stop' }).lost).toEqual([]);
    const r = two({ t: 'Stop' }, { t: 'Soft' });
    expect([r.signs.map((x) => x.t), r.lost.map((x) => x.t)]).toEqual([['Stop'], ['Soft']]);
  });
});

describe('an older app saves the song', () => {
  // It names only the columns it changed, and knows nothing of band_marks.
  const row = { lyrics: WORDS, chord_chart: null as unknown, band_marks: marksToStore(marks(SIGNS, { names: { bv: 'Drums' } }), WORDS, null) as unknown };
  const old = (patch: object) => ({ ...row, ...patch });
  it('its title only: every sign on its word', () => expect(signsNow(openMarks(old({ title: 'New' })).marks, WORDS).signs).toEqual(SIGNS));
  it('a line above and a word corrected: every sign on its word still', () => {
    const lyrics = WORDS.replace('# Verse 1\n', '# Verse 1\nOne more line\n').replace('half of', 'most of');
    const s = openMarks(old({ lyrics }));
    expect(signsNow(s.marks, lyrics)).toEqual({ signs: [SIGNS[0], { ...SIGNS[1], l: 2 }, { ...SIGNS[2], l: 3 }, { ...SIGNS[3], l: 7 }], lost: [] });
    expect(s.marks!.names).toEqual({ bv: 'Drums' });
  });
  it('a chart written over the band’s: its signs are back on the bars, what doesn’t fit is told', () => {
    const was = chart([{ label: 'Verse', cue: 'Drums out', bars: bars(4, { 1: { cue: 'Stop' }, 3: { times: { 2: 'Build' }, fermata: true } }) }, { label: 'Solo', bars: bars(2, { 0: { cue: 'Soft' } }) }]);
    const stored = marksToStore(null, WORDS, was);
    const r = openMarks({ chord_chart: chart([{ label: 'Verse', bars: bars(4) }]), band_marks: stored });
    expect(barsOf(r.chart)).toEqual(barsOf(was).slice(0, 3));
    expect(r.marks!.signs).toEqual([{ a: '', w: 'solo · 1', t: 'Soft' }]);
    expect(signsNow(r.marks, WORDS).lost).toHaveLength(1);
    // Taken away altogether: none is forgotten.
    expect(signsNow(openMarks({ chord_chart: null, band_marks: stored }).marks, WORDS).lost).toHaveLength(4);
  });
  it('a chart that still has signs is as it was written', () => {
    const now = chart([{ label: 'Verse', bars: bars(4, { 0: { cue: 'Soft' } }) }]);
    const r = openMarks({ chord_chart: now, band_marks: { bars: [{ s: 'verse', o: 0, b: 2, cue: 'Stop' }] } });
    expect(r.chart).toBe(now);
  });
});

describe('a chart comes, changes and goes', () => {
  const verse = chart([{ label: 'Verse 1', bars: bars(4) }]);
  it('comes: the signs go on its bars, one with no bar stays on its word', () => {
    const r = moveChart(marks(), WORDS, null, verse);
    expect(r.lost).toBe(1);
    expect(barsOf(r.chart)).toEqual([{ s: 'verse 1', o: 0, b: -1, cue: 'Guitar only' }, { s: 'verse 1', o: 0, b: 0, cue: 'Stop' }, { s: 'verse 1', o: 0, b: 3, cue: 'Build', hold: true }]);
    expect(signsNow(r.marks, WORDS).signs).toEqual([SIGNS[3]]);
  });
  it('goes: they are on the words again', () => {
    const on = moveChart(marks(), WORDS, null, verse);
    const off = moveChart(on.marks, WORDS, on.chart, null);
    expect(off.chart).toBeNull();
    expect(signsNow(off.marks, WORDS).signs.map((x) => [x.l, x.t, x.hold])).toEqual([[0, 'Guitar only', undefined], [1, 'Stop', undefined], [2, 'Build', true], [6, 'Soft', undefined]]);
  });
  it('is replaced: they pass to the new one; past its end, to the bar their word is played on', () => {
    const on = moveChart(marks(), WORDS, null, verse);
    const r = moveChart(on.marks, WORDS, on.chart, chart([{ label: 'Verse 1', bars: bars(2) }]));
    expect(barsOf(r.chart).map((x) => x.cue)).toEqual(['Guitar only', 'Stop', 'Build']);
    expect(signsNow(r.marks, WORDS).signs).toEqual([SIGNS[3]]);
    expect(r.lost).toBe(1);
  });
  it('one with signs of its own keeps them', () => {
    const own = chart([{ label: 'Verse 1', bars: bars(4, { 2: { cue: 'Soft' } }) }]);
    expect(barsOf(moveChart(null, WORDS, verse, own).chart)).toEqual(barsOf(own));
  });
});

describe('the copy of the chart’s signs (333: the same cases run in song_band_marks_take.pglite.mjs)', () => {
  const cases = JSON.parse(barCases) as { name: string; chart: SongChart; bars: unknown[] }[];
  it.each(cases)('$name', ({ chart: c, bars: b }) => expect(barsOf(c)).toEqual(b));

  const with_ = (cue?: string) => chart([{ label: 'Chorus', bars: bars(1, cue ? { 0: { cue } } : {}) }]);
  const old: BandMarks = { names: { v2: 'Theo' }, bars: barsOf(with_('Build')) };
  it('a chart accepted: the copy is of its signs, so an older app can’t bring the old ones back', () => {
    const now = keepBars(old, with_('Soft'), true);
    expect(now).toEqual({ names: { v2: 'Theo' }, bars: [{ s: 'chorus', o: 0, b: 0, cue: 'Soft' }] });
    expect(barsOf(openMarks({ chord_chart: with_(), band_marks: now }).chart)).toEqual(now!.bars);
  });
  it('accepted with none: none come back; from an app that may have dropped them, they stay', () => {
    expect(keepBars(old, with_(), true)).toEqual({ names: { v2: 'Theo' } });
    expect(keepBars(old, with_(), false)).toEqual(old);
    expect(keepBars({ bars: old.bars }, with_(), true)).toBeNull();
  });
  it('the chart taken away: they stay, to be put back by hand', () => expect(keepBars(old, null, true)).toEqual(old));
});

describe('two lines that read alike', () => {
  const song = '# Verse 1\nOne line to play\nAnother line to play';
  const mine = withSigns({}, song, [{ l: 2, w: 2, t: 'Build' }])!;
  it('an older app writes the sign’s line anew: on no word, still kept, and back with its line', () => {
    const lyrics = song.replace('Another line to play', 'Nobody knows this one');
    const read = openMarks({ lyrics, chord_chart: null, band_marks: JSON.parse(JSON.stringify(mine)) } as never).marks;
    const r = signsNow(read, lyrics);
    expect([r.signs, r.lost.map((x) => x.t)]).toEqual([[], ['Build']]);
    expect(signsNow(marksToStore(read, lyrics, null), song).signs).toEqual([{ l: 2, w: 2, t: 'Build' }]);
  });
  it('only the line next to it changed: my sign isn’t touched, and theirs taken off stays off', () => {
    const now = marksToStore(mine, song.replace('One line', 'Our line'), null)!;
    expect(sameMarks(now, mine)).toBe(false);
    expect(touchedMarks(mine, now, true)).toBe(false);
    expect(mergeMarks(mine, now, null)).toEqual({ marks: null, clash: false });
  });
  it('a song full of them still fits in the column', () => {
    const lines = Array.from({ length: 80 }, (_, i) => `Every night on the long road back from Canal Street number ${i}`);
    const full = lines.join('\n');
    const signs = lines.flatMap((_, l) => [0, 3, 6, 9].map((w) => ({ l, w, t: 'Build' })));
    const kept = marksToStore(withSigns({}, full, signs), full, null)!;
    expect(kept.signs).toHaveLength(320);
    expect(new Blob([JSON.stringify(kept)]).size).toBeLessThan(60000);
    expect(signsNow(kept, full).signs).toHaveLength(320);
  });
});

describe('two people wrote on it', () => {
  const base = marks([SIGNS[1]], { names: { v2: 'Theo' } });
  it('different signs and names: both stay', () => {
    const mine = marks([SIGNS[1], SIGNS[2]], { names: { v2: 'Theo', bv: 'Drums' } });
    const theirs = marks([SIGNS[1], SIGNS[3]], { names: { v2: 'Mia' } });
    const r = mergeMarks(base, mine, theirs);
    expect(r.clash).toBe(false);
    expect(signsNow(r.marks, WORDS).signs).toEqual(SIGNS.slice(1));
    expect(r.marks!.names).toEqual({ v2: 'Mia', bv: 'Drums' });
  });
  it('one taken off by one of us is off', () => expect(mergeMarks(base, marks([]) ?? null, marks([SIGNS[1], SIGNS[3]])).marks!.signs!.map((x) => x.t)).toEqual(['Soft']));
  it('the same one, two ways: a question, mine given back', () => {
    const r = mergeMarks(base, marks([{ ...SIGNS[1], t: 'Soft' }]), marks([{ ...SIGNS[1], t: 'Build' }]));
    expect(r.clash).toBe(true);
    expect(r.marks!.signs![0].t).toBe('Soft');
  });
});
