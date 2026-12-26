import { describe, expect, it } from 'vitest';
import type { SongChart } from '@/lib/ireal';
import { barOf, chartSigns, fromBars, ownOnWords, signsOf, signsOnBoxes, signsOnWords, signToks, toBars, type Sign } from '../bandSigns';
import { change, placed, read } from '../words';

const chart = (sections: unknown[]) => ({ v: 1, source: 'ireal', title: 'x', sections }) as SongChart;
const bars = (n: number, on: Record<number, object> = {}) => Array.from({ length: n }, (_, i) => ({ chords: ['C'], ...on[i] }));
const words = '[Verse 1]\n[C]Paper lamps on [G]Lantern Street\n{v2}[C]Playing half of [D]every song{/v2}\n\n[Chorus]\n[F]Hold on [G]to me\n\n[Verse 2]\nNo chords in here\nJust two lines\n\n[Chorus]\n[F]Hold on [G]to me';

describe('signs on the words', () => {
  it('goes on the word its bar starts on, voices or not', () => {
    const r = signsOnWords(chart([{ label: 'Verse 1', bars: bars(4, { 1: { cue: 'Stop' }, 3: { cue: 'Build', fermata: true } }) }]), words);
    expect(r.bars).toEqual([{ line: '0:0', chord: 1, word: 3, t: 'Stop' }, { line: '0:1', chord: 1, word: 3, t: 'Build · Hold' }]);
  });
  it('a chorus written once serves every chorus', () => {
    const r = signsOnWords(chart([{ label: 'Verse 1', bars: bars(4) }, { label: 'Chorus', cue: 'Drums out', bars: bars(2, { 1: { cue: 'Stop' } }) }]), words);
    expect(r.sections).toEqual({ 1: 'Drums out', 3: 'Drums out' });
    expect(r.bars.map((b) => b.line)).toEqual(['1:0', '3:0']);
  });
  it('with no chord to match, only the line is told', () => {
    const r = signsOnWords(chart([{ label: 'Verse 2', bars: bars(8, { 5: { cue: 'Soft' } }) }]), words);
    expect(r.bars).toEqual([{ line: '2:1', chord: -1, word: 0, t: 'Soft' }]);
  });
  it('a part with no words keeps its signs, in its place', () => {
    const r = signsOnWords(chart([{ label: 'Intro', cue: 'Bass only', bars: bars(4, { 3: { cue: 'Stop' } }) }, { label: 'Verse 1', bars: bars(4) }, { label: 'Solo', bars: bars(2, { 0: { cue: 'Build' } }) }]), words);
    expect(r.before).toEqual({ 0: [{ name: 'Intro', bars: 4, from: 0, t: 'Bass only, bar 4 Stop' }], 1: [{ name: 'Solo', bars: 2, from: 8, t: 'bar 1 Build' }] });
  });
  it('no chart, no signs', () => expect(signsOnWords(null, words)).toEqual({ bars: [], sections: {}, before: {} }));
});

describe('the chart’s signs in the words editor', () => {
  it('each on its word, with the bar it is written on', () => {
    const r = chartSigns(chart([{ label: 'Verse 1', cue: 'Bass only', bars: bars(4, { 1: { cue: 'Stop' }, 3: { cue: 'Build', fermata: true } }) }]), words);
    expect(r).toEqual([{ l: 0, w: -1, t: 'Bass only', at: [0, -1, 0] }, { l: 1, w: 3, t: 'Stop', at: [0, 1, 0] }, { l: 2, w: 3, t: 'Build', hold: true, at: [0, 3, 0] }]);
  });
  it('written for one time only: it opens on that time', () => {
    const c = chart([{ label: 'Chorus', bars: bars(2, { 0: { times: { 2: 'Build' } } }) }, { label: 'Verse 2', bars: bars(1) }, { label: 'Chorus', bars: bars(2) }]);
    const twice = chart([{ label: 'Verse 1', bars: [{ chords: ['C'], repeatStart: true, times: { 2: 'Build' } }, { chords: ['G'], repeatEnd: true }] }]);
    expect(chartSigns(c, words)).toEqual([]);
    expect(chartSigns(twice, words)).toEqual([{ l: 2, w: 0, t: 'Build', at: [0, 0, 2] }]);
  });
  it('two bars on one line: both are there, and still are on the words once the chart goes', () => {
    const c = chart([{ label: 'Verse 2', bars: bars(8, { 1: { cue: 'Soft' }, 2: { cue: 'Stop' }, 3: { cue: 'Stop' } }) }]);
    expect(chartSigns(c, words)).toEqual([{ l: 6, w: 0, t: 'Soft · Stop', at: [0, 1, 0] }]);
    expect(fromBars(c, words)).toEqual([{ l: 6, w: 0, t: 'Soft · Stop' }]);
  });
});

const N: Sign[] = [{ l: 0, w: -1, t: 'Guitar only' }, { l: 1, w: 1, t: 'Stop' }, { l: 2, w: 3, t: 'Build', hold: true }];
describe('signs with no chart', () => {
  it('drawn on the word, with its chord or without', () => {
    const r = ownOnWords(N, words);
    expect(r.sections).toEqual({ 0: 'Guitar only' });
    expect(r.bars).toEqual([{ line: '0:0', word: 1, chord: -1, t: 'Stop' }, { line: '0:1', word: 3, chord: 1, t: 'Build · Hold' }]);
  });
  const edit = (from: number, to: number, ins: string) => { const p = read('# Verse 1\nPaper lamps on Lantern\nPlaying half of every song'), m = { ...p, toks: signToks(p.plain, N) }; expect(signsOf(m, placed(m))).toEqual(N); const r = change(m, m.plain.slice(0, from) + ins + m.plain.slice(to), from + ins.length); return signsOf(r, placed(r)); };
  it('goes with its word when words come before', () => expect(edit(10, 10, 'Old ')[1]).toEqual({ l: 1, w: 2, t: 'Stop' }));
  it('goes with its line when a line comes before', () => expect(edit(10, 10, 'New line\n').map((s) => s.l)).toEqual([0, 2, 3]));
  it('goes when its word goes', () => expect(edit(16, 22, '').map((s) => s.t)).toEqual(['Guitar only', 'Build']));
  it('the section renamed keeps its sign', () => expect(edit(2, 9, 'Intro')[0]).toEqual(N[0]));
  it('a chart comes in and goes: the signs move over and back', () => {
    const c = chart([{ label: 'Verse 1', bars: bars(4) }]), r = toBars(c, words, [...N, { l: 4, w: 0, t: 'Soft' }]);
    expect(r.lost).toBe(1);
    expect(r.chart.sections[0].cue).toBe('Guitar only');
    expect(r.chart.sections[0].bars.map((b) => [b.cue, b.fermata])).toEqual([['Stop', undefined], [undefined, undefined], [undefined, undefined], ['Build', true]]);
    expect(fromBars(r.chart, words)).toEqual([N[0], { l: 1, w: 0, t: 'Stop' }, N[2]]);
    expect(barOf(c, words, 2, 2)).toEqual([0, 2, 1]);
    expect(barOf(c, words, 0, -1)).toEqual([0, -1, 1]);
  });
});

describe('signs on the boxes of a song with no chart', () => {
  const text = '# Verse\n[C]Paper lamps [C]on [G]Lantern Street\n[G]Playing [D]half of it\nNo chords here\n\n# Bridge\nJust words';
  it('over the box played on their word; the same chord twice in a row is one box', () => {
    const signs: Sign[] = [{ l: 0, w: -1, t: 'Soft' }, { l: 1, w: 1, t: 'Build' }, { l: 1, w: 4, hold: true }, { l: 2, w: 0, t: 'Stop' }, { l: 2, w: 3, t: 'half time' }, { l: 4, w: -1, t: 'Drums out' }];
    // C, G, D: "lamps" is still on the C; "Playing" still on the G of the line before.
    expect(signsOnBoxes(signs, text)).toEqual({ 0: { head: 'Soft', boxes: { 0: 'Build', 1: 'Hold · Stop', 2: 'half time' } }, 1: { head: 'Drums out', boxes: {} } });
  });
  it('on a line with no chords: the last box before it; none lost', () => {
    expect(signsOnBoxes([{ l: 3, w: 1, t: 'Stop' }], text)[0].boxes).toEqual({ 2: 'Stop' });
  });
});
