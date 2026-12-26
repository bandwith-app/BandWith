import { describe, expect, it } from 'vitest';
import { songOf as song } from './fixtures';
import { demoScore } from './scoreFixtures';
import { drawnChords } from '../../score/__tests__/drawnChords';
import { dress, fileCells, link, partsOf, wordChords } from '../score';
import { followContext } from '@/lib/followTempo';
import { buildTimeline } from '@/lib/playhead';
import { roomyBoxes } from '@/app/components/score/ScoreSheet';
import { cellOf, foldChart, playOut, writtenOut } from '../play';
import type { SongChart } from '@/lib/ireal';

const o = { full: false, signs: true, room: () => 'm' };
const room = o.room;
const xmlOf = (id: string) => { const s = song(id); return demoScore(id, s.t, s.own!)!; };
const count = (x: string, re: RegExp) => (x.match(re) ?? []).length;

describe('the score on the song', () => {
  it.each(['slow-tide', 'lantern-street'])('%s: read by the app, its form is the chart’s', (id) => {
    const s = song(id), l = link(xmlOf(id), s.own, s.bars)!;
    expect(l.follows).toBe(true); expect(l.base).toBe(s.own); expect(l.parts.map((p) => p.name)).toEqual(['Voice', 'Guitar', 'Bass', 'Drums']); expect(l.parts.every((p) => p.plays)).toBe(true); expect(l.bars).toBe(s.bars);
  });
  it('every bar lasts four beats, in every part', () => { for (const id of ['slow-tide', 'lantern-street']) for (const m of xmlOf(id).match(/<measure[\s\S]*?<\/measure>/g)!) expect([...m.matchAll(/<note>([\s\S]*?)<\/note>/g)].filter((n) => !n[1].includes('<chord/>')).reduce((n, x) => n + Number(x[1].match(/<duration>(\d+)/)![1]), 0)).toBe(8); });
  it('the words under the notes are the song’s words', () => {
    const s = song('slow-tide'), l = link(xmlOf('slow-tide'), s.own, s.bars)!, x = dress(xmlOf('slow-tide'), l, 'P1', { ...o, full: true })!.xml;
    let out = ''; for (const m of x.matchAll(/<syllabic>(\w+)<\/syllabic><text>([^<]*)</g)) out += m[2] + (/begin|middle/.test(m[1]) ? '' : ' ');
    const sung = s.lyrics.split('\n').filter((x) => !/^(#|\[(Verse|Chorus|Bridge|Outro))/.test(x)).join(' ').replace(/\{[^}]*\}|\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
    expect(out.trim()).toBe(sung);
  });
  it('written short: the signs are the chart’s, each bar has its cell', () => {
    const s = song('lantern-street'), l = link(xmlOf('lantern-street'), s.own, s.bars)!, d = dress(xmlOf('lantern-street'), l, 'P1', o)!;
    expect(d.cells).toHaveLength(18); expect(d.cells[8]).toBe('1:0'); expect(count(d.xml, /<repeat direction="backward"/g)).toBe(1); expect(count(d.xml, /<ending [^>]*type="start"/g)).toBe(2); expect(count(d.xml, /<ending [^>]*type="stop"/g)).toBe(2);
    expect(d.over.get(0)).toMatchObject({ label: 'Verse', cues: ['2nd: Bass and voice'] }); expect(d.over.get(7)!.cues).toEqual(['1st: Stop', '2nd: Build']); expect(d.xml).toContain('<text>1. Pa'); expect(d.xml).toContain('<text>2. Shut');
    expect(dress(xmlOf('lantern-street'), l, 'P1', { ...o, signs: false })!.over.get(7)).toBeUndefined();
  });
  it('D.S. al Coda, and in full', () => {
    const s = song('slow-tide'), x = xmlOf('slow-tide'), l = link(x, s.own, s.bars)!, d = dress(x, l, 'P1', o)!, f = dress(x, l, 'P4', { ...o, full: true })!;
    expect([...d.over].filter(([, v]) => v.symbols.length || v.end.length || v.toCoda).map(([i, v]) => [i, v.symbols.join(), v.end.join(), !!v.toCoda])).toEqual([[4, 'segno', '', false], [17, '', '', true], [23, '', 'D.S. al Coda', false], [24, 'coda', '', false]]);
    expect(f.cells).toHaveLength(42); expect(new Set(f.cells).size).toBe(42); expect(f.cells).toEqual(writtenOut(s.own!).cells.flat()); expect(count(f.xml, /<harmony/g)).toBe(0); expect(count(f.xml, /<clef>/g)).toBe(1); expect(f.xml).toContain("<multiple-rest>4<"); expect(count(f.xml, /<repeat|<ending/g)).toBe(0);
  });
  it('a chord changed on the chart changes on the score', () => {
    const s = song('slow-tide'), own: SongChart = { ...s.own!, sections: s.own!.sections.map((c, i) => (i === 1 ? { ...c, bars: c.bars.map((b, j) => (j === 1 ? { ...b, chords: ['D-7', 'G7/B'] } : b)) } : c)) };
    const d = dress(xmlOf('slow-tide'), link(xmlOf('slow-tide'), own, s.bars)!, 'P2', o)!, m = d.xml.match(/<measure number="6">[\s\S]*?<\/measure>/)![0];
    expect(m).toContain('<kind>minor-seventh</kind>'); expect(m).toContain('<bass-step>B</bass-step>'); expect(m.indexOf('minor-seventh')).toBeLessThan(m.indexOf('dominant'));
  });
  it('the chart written another way still leads the score, with its signs', () => {
    const s = song('lantern-street'), full = writtenOut(s.own!).chart, l = link(xmlOf('lantern-street'), full, s.bars)!; expect(l.follows).toBe(true);
    expect(l.base.sections[0].bars[7].times).toEqual({ 1: 'Stop', 2: 'Build' }); expect(l.base.sections[0].times).toEqual({ 2: 'Bass and voice' }); expect(playOut(l.base).flatMap((p) => p.bars)).toHaveLength(s.bars);
    expect(link(xmlOf('lantern-street'), foldChart(full), s.bars)!.follows).toBe(true);
  });
  it('another number of bars: it stays still', () => { const s = song('lantern-street'); expect(link(xmlOf('slow-tide'), s.own, s.bars)!.follows).toBe(false); expect(partsOf('nope')).toEqual([]); });
});

describe('the bars as the song calls them', () => {
  const at = (cells: string[]) => cells.flatMap((c) => c.split(' '));
  it('written another way: each bar answers to every name the song has for it, short and in full', () => {
    const s = song('lantern-street'), full = writtenOut(s.own!).chart, names = playOut(full).flatMap((p) => p.bars).map(cellOf), l = link(xmlOf('lantern-street'), full, s.bars)!;
    const inFull = dress(xmlOf('lantern-street'), l, l.parts[0].id, { full: true, signs: true, room })!, short = dress(xmlOf('lantern-street'), l, l.parts[0].id, { full: false, signs: true, room })!;
    expect(inFull.cells).toEqual(names);
    expect(at(short.cells).sort()).toEqual([...names].sort());
    expect(short.cells.length).toBeLessThan(names.length);
    expect(at(fileCells(l)).filter(Boolean).sort()).toEqual([...names].sort());
  });
  it('words and no chart: by their place, when there are as many', () => {
    const s = song('slow-tide'), l = link(xmlOf('slow-tide'), null, s.bars)!;
    expect(l.follows).toBe(true);
    expect(dress(xmlOf('slow-tide'), l, l.parts[0].id, { full: true, signs: true, room })!.cells).toEqual(Array.from({ length: s.bars }, (_, i) => `@${i}`));
    expect(link(xmlOf('slow-tide'), null, s.bars + 4)!.follows).toBe(false);
  });
  it('a trumpet reads its chords where its notes are, a bass an octave away reads them as they are', () => {
    const s = song('slow-tide'), l = link(xmlOf('slow-tide'), s.own, s.bars)!, id = l.parts.find((p) => p.name === 'Bass')!.id;
    const as = (transpose: number) => { const xml = xmlOf('slow-tide'), at = xml.indexOf('</attributes>', xml.indexOf(`<part id="${id}"`)); return `${xml.slice(0, at)}<transpose><chromatic>${transpose % 12}</chromatic><octave-change>${Math.trunc(transpose / 12)}</octave-change></transpose>${xml.slice(at)}`; };
    const roots = (transpose: number) => [...dress(as(transpose), l, id, { full: false, signs: true, room })!.xml.matchAll(/<root-step>(\w)<\/root-step>(?:<root-alter>(-?\d)<\/root-alter>)?/g)].map((m) => 'C D EF G A B'.indexOf(m[1]) + Number(m[2] ?? 0));
    expect(roots(-12)).toEqual(roots(0));
    expect(roots(-2)).toEqual(roots(0).map((n) => (n + 2) % 12));
  });
});

describe('a song of words only: its chords over the notes', () => {
  const chordsOf = (lyrics: string, more: object = {}) => {
    const timeline = buildTimeline({ lyrics, timeSignature: '4/4', bpm: 100, ...more })!;
    return { chords: wordChords(followContext(timeline, lyrics), lyrics), bars: timeline.bars.length };
  };
  it('chord rows say how many bars each part has: every bar has its own', () => {
    const { chords, bars } = chordsOf('[Verse]\n[Am] | [F] | [C] [G] | [Am]\nRain on the avenue\nand nobody home');
    expect(bars).toBe(4);
    expect(chords!.map((c) => c.filter((x) => x !== '/').join(' '))).toEqual(['A-', 'F', 'C G', 'A-']);
    expect(chords![2]).toEqual(['C', '/', 'G', '/']);
  });
  it('a chord as typed over the words is written whole on the score: Em7 is never E', () => {
    const { chords } = chordsOf('[Verse]\n[Em7] | [Cmaj7] | [B7b9/D#] | [F#m]\nRain on the avenue\nand nobody home');
    expect(chords!.flat().filter((c) => c !== '/')).toEqual(['E-7', 'C^7', 'B7b9/D#', 'F#-']);
  });
  it('a chord the engraver has no name for keeps its own', async () => {
    const s = song('slow-tide'), xml = xmlOf('slow-tide'), said = Array.from({ length: s.bars }, (_, i) => (i === 5 ? ['B7b9/D#'] : []));
    const l = link(xml, null, s.bars, said)!, d = dress(xml, l, l.parts[0].id, { full: false, signs: true, room })!;
    expect(await drawnChords(d.xml)).toEqual(['B7♭9/D♯']);
  });
  it('chords over words nobody timed: their bars aren’t known, nothing is guessed', () => {
    expect(chordsOf('[Verse]\n[Am]Rain on the [F]avenue\nand [C]nobody home').chords).toBeNull();
  });
  it('they stand on the score when it has as many bars, and never when it has not', () => {
    const s = song('slow-tide'), xml = xmlOf('slow-tide'), said = Array.from({ length: s.bars }, (_, i) => (i === 5 ? ['F#m7'] : []));
    const l = link(xml, null, s.bars, said)!, d = dress(xml, l, l.parts[0].id, { full: false, signs: true, room })!;
    expect(count(d.xml, /<harmony/g)).toBe(1);
    // In full, once each time that bar is played: the D.S. comes back to it.
    expect(count(dress(xml, l, l.parts[0].id, { full: true, signs: true, room })!.xml, /<harmony/g)).toBe(2);
    expect(d.xml).toMatch(/<root-step>F<\/root-step><root-alter>1<\/root-alter>/);
    const own = link(xml, null, s.bars)!.base;
    expect(link(xml, null, s.bars, said.slice(1))!.base).toBe(own);
    expect(link(xml, null, s.bars, null)!.base).toBe(own);
  });
});

describe('the frame of the bar that plays', () => {
  const bar = (left: number, top: number) => ({ left, top, width: 100, height: 60 }) as Parameters<typeof roomyBoxes>[0][number];
  const name = (left: number, top: number) => ({ left, right: left + 10, top, bottom: top + 16 });
  it('goes around the chord above the bar, one height for its line, with air before the first number', () => {
    const [a, b, c] = roomyBoxes([bar(20, 50), bar(120, 50), bar(20, 200)], { names: [name(130, 38), name(30, 170)], notes: [name(140, 101), name(30, 60)] });
    expect([a.top, b.top]).toEqual([39, 39]);
    // Down to a note far under the lines.
    expect(a.top + a.height).toBe(120);
    expect(b.left).toBe(120);
    expect(a.left).toBe(15);
    expect(a.left + a.width).toBe(120);
    // What stands well above the line isn't this bar's.
    expect(c.top).toBe(200);
  });
});
