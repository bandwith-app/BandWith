import { describe, expect, it } from 'vitest';
import type { ChartBar, SongChart } from '@/lib/ireal';
import { clockOf, fromBars, signsOnWords } from '../bandSigns';
import { songOf as song } from './fixtures';
import { foldChart, hasRoad, orderOf, playOut, roadIssue, sectionPlays, setPlays, toggleRoad, writtenOut } from '../play';

const chords = (c: SongChart) => playOut(c).flatMap((p) => p.bars.map((b) => b.chords.join(' '))).join(' ');
const size = (c: SongChart) => c.sections.reduce((n, s) => n + s.bars.length, 0);
const chart = (...s: [string, string, Partial<Record<number, Partial<ChartBar>>>?][]): SongChart => ({ v: 1, source: 'ireal', title: 'x', sections: s.map(([label, b, on]) => ({ label, bars: b.split(' ').map((c, i) => ({ chords: [c], ...on?.[i] })) })) });
const words = (id: string) => [...song(id).lyrics.matchAll(/\[([A-G][^\]]*)\]/g)].filter((m) => !/^(Verse|Chorus|Bridge|Outro)/.test(m[1])).map((m) => m[1]);

describe('one song, three views', () => {
  it.each(['ferry-lights', 'lantern-street'])('%s: the short chart plays as many bars as the words have', (id) => { expect(song(id).bars).toBe(words(id).length); });
  it('every line of words sits on its bars', () => { for (const id of ['ferry-lights', 'lantern-street', 'slow-tide']) { const c = song(id).clock; expect(c.lines.reduce((n, l) => n + l.n, 0)).toBe(words(id).length); expect(c.lines.every((l) => l.n === 2)).toBe(true); expect(c.lines.every((l, i) => !i || l.bar > c.lines[i - 1].bar)).toBe(true); } });
  it('the chart’s chords are the words’ chords, bar by bar', () => { const s = song('slow-tide'), at = s.clock.lines.flatMap((l) => l.chords).map((i) => s.clock.harmony[i]); let last = ''; const heard = s.clock.lines.flatMap((l) => l.chords).map((i) => playOut(s.own!).flatMap((p) => p.bars)[i].chords[0]); void at; void last; expect(heard.map((c) => c.replace('-', 'm'))).toEqual(words('slow-tide')); });
  it('an intro with no words: the words wait, and it says how long', () => { const s = song('slow-tide'); expect(s.clock.lines[0].bar).toBe(4); expect(signsOnWords(s.own, s.lyrics).before).toEqual({ 0: [{ name: 'Intro', bars: 4, from: 0, t: '' }] }); });
  it('orders', () => { expect(orderOf(song('ferry-lights').own!)).toBe('Verse · Chorus · Verse · Chorus · Bridge · Chorus'); expect(orderOf(song('slow-tide').own!)).toBe('Intro · Verse · Chorus · Bridge · Verse · Chorus · Coda'); });
  it('a sign for one time only goes on that verse', () => { const s = song('lantern-street'), r = signsOnWords(s.own, s.lyrics); expect(r.sections).toEqual({ 2: 'Bass and voice' }); expect(r.bars.map((b) => [b.line, b.t])).toEqual([['0:3', 'Stop'], ['2:3', 'Build']]); expect(fromBars(s.own!, s.lyrics)).toHaveLength(3); });
  it('a verse with its repeat inside is one verse', () => { const c = clockOf(chart(['Verse', 'C G', { 0: { repeatStart: true }, 1: { repeatEnd: true } }]), '[Verse 1]\n[C]One [G]two\n[C]three [G]four'); expect(c.lines).toEqual([{ at: '0:0', bar: 0, n: 2, chords: [0, 1] }, { at: '0:1', bar: 2, n: 2, chords: [2, 3] }]); });
  it('a chart with no words still plays', () => expect(clockOf(chart(['A', 'C G F C']), '').bars).toBe(4));
});
describe('written out, and back', () => {
  it.each(['ferry-lights', 'lantern-street', 'slow-tide'])('%s: written out plays the same, with no sign left; folded it is short again', (id) => {
    const own = song(id).own!, full = writtenOut(own); expect(hasRoad(full.chart)).toBe(false); expect(chords(full.chart)).toBe(chords(own)); expect(new Set(full.cells.flat()).size).toBe(song(id).bars);
    const back = foldChart(full.chart)!; expect(chords(back)).toBe(chords(own)); expect(size(back)).toBeLessThanOrEqual(size(own)); expect(roadIssue(back)).toBe(null); expect(orderOf(back).replace(/Coda/, 'X')).toBe(orderOf(own).replace(/Coda/, 'X'));
    expect(fromBars(back, song(id).lyrics)).toEqual(fromBars(own, song(id).lyrics));
  });
  it('three times, first and second ending, nothing to fold', () => {
    const three = foldChart(chart(['Verse 1', 'C F G C'], ['Verse 2', 'C F G C'], ['Verse 3', 'C F G C'], ['Outro', 'F C']))!; expect(size(three)).toBe(6); expect(three.sections[0].bars[3].text).toBe('3x');
    const two = foldChart(chart(['A', 'C F G C A- D- G G7'], ['A', 'C F G C A- D- G C']))!; expect(size(two)).toBe(9); expect(two.sections[0].bars.map((b) => b.ending ?? 0).join('')).toBe('000000012');
    expect(foldChart(chart(['A', 'C F G C'], ['B', 'A- D- G C']))).toBe(null);
  });
  it('random songs: a fold never changes what is played', () => {
    let seed = 7, folded = 0; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let t = 0; t < 250; t++) {
      const parts = { Verse: ['C G A- F', 'C G A- F C G F F'][rnd(2)], Chorus: ['F G C C', 'F G A- A- F G C C'][rnd(2)], Bridge: 'D- G E- A-', Solo: 'C C F F' } as Record<string, string>;
      const c = chart(...Array.from({ length: 2 + rnd(7) }, (): [string, string] => { const k = Object.keys(parts)[rnd(4)]; let b = parts[k]; if (!rnd(4)) b = b.replace(/\S+$/, 'E'); return [k, b]; }));
      if (!rnd(2)) c.sections[rnd(c.sections.length)].bars[1].cue = 'Stop';
      const f = foldChart(c); if (!f) continue; folded++;
      expect(chords(f)).toBe(chords(c)); expect(size(f)).toBeLessThan(size(c)); expect(roadIssue(f)).toBe(null);
      const cues = (x: SongChart) => writtenOut(x).chart.sections.flatMap((s) => s.bars.map((b) => b.cue ?? '')).join('|'); expect(cues(f)).toBe(cues(c));
    }
    expect(folded).toBeGreaterThan(60);
  });
});
describe('putting the signs', () => {
  it('on and off leaves the bar as it was', () => { const b: ChartBar = { chords: ['C'], text: 'solo' }; for (const k of ['start', 'one', 'two', 'segno', 'coda', 'fine', 'ds-al-coda', 'dc-al-fine'] as const) { const x = toggleRoad(b, k); expect(JSON.parse(JSON.stringify(x))).not.toEqual(b); expect(JSON.parse(JSON.stringify(toggleRoad(x, k)))).toEqual(b); } });
  it('one jump at a time; Fine stays with it', () => { const b = toggleRoad(toggleRoad(toggleRoad({ chords: ['C'] }, 'fine'), 'ds-al-coda'), 'dc-al-fine'); expect(b.text).toBe('Fine D.C. al Fine'); });
  it('a section twice', () => { const b = chart(['A', 'C G']).sections[0].bars, x = setPlays(b, 3); expect(sectionPlays(x)).toBe(3); expect(chords({ ...chart(), sections: [{ label: 'A', bars: x }] })).toBe('C G C G C G'); expect(sectionPlays(setPlays(x, 1))).toBe(1); });
  it('says what is missing', () => { expect(roadIssue(chart(['A', 'C G', { 1: { text: 'D.S. al Coda' } }]))).toMatch(/segno/); expect(roadIssue(chart(['A', 'C G', { 0: { repeatStart: true } }]))).toMatch(/Repeat to here/); expect(roadIssue(chart(['A', 'C G F', { 0: { segno: true }, 1: { coda: true }, 2: { text: 'D.S. al Coda' } }]))).toMatch(/two coda/); });
});
