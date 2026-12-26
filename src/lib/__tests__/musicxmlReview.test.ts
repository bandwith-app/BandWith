/** Second pass on songs, Dec 26: files as other programs write them. Made-up scores. */
import { describe, expect, it } from 'vitest';
import { chordLabel, keyLabel, writtenFor, type SongChart } from '../ireal';
import { musicXmlForm, parseMusicXml, parseMusicXmlSong } from '../musicxml';
import { hasRoad, onBar, roadIssue, toggleRoad, writtenOut } from '../songPage/play';
import { copySection, dropBar } from '../songPage/build';
import { unrollChart } from '../unrollChart';

const H = (step: string, kind = 'major', bass = '') => `<harmony><root><root-step>${step[0]}</root-step>${step[1] ? `<root-alter>${step[1] === 'b' ? -1 : 1}</root-alter>` : ''}</root><kind>${kind}</kind>${bass ? `<bass><bass-step>${bass[0]}</bass-step>${bass[1] ? `<bass-alter>${bass[1] === 'b' ? -1 : 1}</bass-alter>` : ''}</bass>` : ''}</harmony>`;
const N = (word = '') => `<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration>${word ? `<lyric number="1"><syllabic>single</syllabic><text>${word}</text></lyric>` : ''}</note>`;
const M = (i: number, body: string) => `<measure number="${i}">${body}</measure>`;
const start = (fifths: number, more = '', mode = 'major') => `<attributes><divisions>1</divisions><key><fifths>${fifths}</fifths><mode>${mode}</mode></key><time><beats>4</beats><beat-type>4</beat-type></time>${more}</attributes>`;
const T = (chromatic: number, diatonic?: number) => `<transpose>${diatonic == null ? '' : `<diatonic>${diatonic}</diatonic>`}<chromatic>${chromatic}</chromatic></transpose>`;
const doc = (parts: string[], head = '') => `<?xml version="1.0" encoding="UTF-8"?><score-partwise><work><work-title>Ferry Lights</work-title></work>${head}<part-list>${parts.map((_, i) => `<score-part id="P${i + 1}"><part-name>p${i}</part-name></score-part>`).join('')}</part-list>${parts.map((p, i) => `<part id="P${i + 1}">${p}</part>`).join('')}</score-partwise>`;
const enc = (s: string) => new TextEncoder().encode(s);
const read = (xml: string) => parseMusicXmlSong(enc(xml), 'ferry.musicxml', { verse: 'Verse' });
const chords = (c?: SongChart) => c?.sections.flatMap((s) => s.bars.map((b) => b.chords.map(chordLabel).join(' ')));

describe('a file in UTF-16', () => {
  it.each([[false], [true]])('opens in the editor too (big-endian: %s)', async (big) => {
    const s = doc([M(1, start(0) + H('C') + N('boats'))]).replace('UTF-8', 'UTF-16');
    const b = new Uint8Array(2 + s.length * 2), hi = big ? 0 : 1;
    b.set(big ? [0xfe, 0xff] : [0xff, 0xfe]);
    for (let i = 0; i < s.length; i++) { b[2 + i * 2 + hi] = s.charCodeAt(i) >> 8; b[3 + i * 2 - hi] = s.charCodeAt(i) & 255; }
    const song = await parseMusicXmlSong(b, 'ferry.musicxml', { verse: 'Verse' });
    expect(chords(song.chart)).toEqual(['C']);
    expect(song.lyrics).toBe('[C]boats');
  });
});

describe('a lead sheet for an instrument that is not in C', () => {
  it.each([
    // the instrument, how its notes move, its written key and chord; what the band plays
    ['B♭ trumpet', T(-2, -1), 2, 'major', ['D', 'G', 'F#'], 'C', ['C', 'F', 'E'], 'Bb'],
    ['E♭ alto sax', T(-9, -5), 0, 'major', ['C', 'F', 'Bb'], 'Eb', ['E♭', 'A♭', 'D♭'], 'Eb'],
    ['E♭ alto sax, in minor', T(-9, -5), 1, 'minor', ['E', 'A', 'B'], 'Gm', ['G', 'C', 'D'], 'Eb'],
    ['B♭ tenor, an octave more', `<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic><octave-change>-1</octave-change></transpose>`, -1, 'major', ['F'], 'Eb', ['E♭'], 'Bb'],
    ['F horn, without the letters it moves', T(-7), 1, 'major', ['G', 'C'], 'C', ['C', 'F'], 'F'],
    ['A clarinet, in sharps', T(-3, -2), 1, 'major', ['G', 'D'], 'E', ['E', 'B'], 'A'],
  ])('%s: the key and the chords come in as they sound', async (_, tr, fifths, mode, written, key, sounding, instrument) => {
    const { chart, lyrics } = await read(doc([written.map((c, i) => M(i + 1, (i ? '' : start(fifths, tr, mode)) + H(c) + N(i ? '' : 'boats'))).join('')]));
    expect(keyLabel(chart!.key)).toBe(key);
    expect(chords(chart)).toEqual(sounding);
    expect(lyrics!.startsWith(`[${sounding[0].replace('♭', 'b')}]boats`)).toBe(true);
    expect(writtenFor(chart!)).toBe(instrument);
  });

  it('the bass of a chord moves too; an octave alone (a guitar) is nothing to say', async () => {
    const slash = await read(doc([M(1, start(2, T(-2, -1)) + H('D', 'major', 'F#') + N())]));
    expect(chords(slash.chart)).toEqual(['C/E']);
    const guitar = await read(doc([M(1, start(0, '<transpose><diatonic>0</diatonic><chromatic>0</chromatic><octave-change>-1</octave-change></transpose>') + H('C') + N())]));
    expect(chords(guitar.chart)).toEqual(['C']);
    expect(writtenFor(guitar.chart!)).toBeUndefined();
  });

  it('a score saved at concert pitch, or with its chords on a part in C, stays as it is', async () => {
    const concert = await read(doc([M(1, start(0, T(-2, -1)) + H('C') + N())], '<defaults><concert-score/></defaults>'));
    expect([concert.chart!.key, chords(concert.chart), writtenFor(concert.chart!)]).toEqual(['C', ['C'], undefined]);
    const two = await read(doc([M(1, start(2, T(-2, -1)) + N('x')), M(1, start(0) + H('C') + N())]));
    expect([two.chart!.key, chords(two.chart), writtenFor(two.chart!)]).toEqual(['C', ['C'], undefined]);
  });

  it('a player who changes instrument halfway: each bar from the one it is written for', async () => {
    const { chart } = await read(doc([M(1, start(2, T(-2, -1)) + H('D') + N()) + M(2, `<attributes>${T(-9, -5)}</attributes>` + H('A') + N())]));
    expect(chords(chart)).toEqual(['C', 'C']);
  });

  it('the form of a score, for the pages: its key and its chords as they sound too', () => {
    const { chart } = musicXmlForm(doc([M(1, start(2, T(-2, -1)) + H('D') + N())]));
    expect([chart.key, chords(chart)]).toEqual(['C', ['C']]);
    // No chords, and only a trumpet in it.
    expect(musicXmlForm(doc([M(1, start(2, T(-2, -1)) + N())])).chart.key).toBe('C');
  });
});

describe('an ending numbered "1, 2"', () => {
  const volta = (n: string, body: string, back = true) => `<barline location="left"><ending number="${n}" type="start"/></barline>${body}<barline location="right"><ending number="${n}" type="stop"/>${back ? '<repeat direction="backward"/>' : ''}</barline>`;
  const score = (first: string, second?: string) =>
    parseMusicXml(doc([M(1, start(0) + '<barline location="left"><repeat direction="forward"/></barline>' + H('C') + N()) + M(2, volta(first, H('G') + N())) + (second ? M(3, volta(second, H('F') + N(), false)) : M(3, H('F') + N())) + M(4, H('A') + N())]));
  const played = (c: SongChart) => unrollChart(c).map((b) => b.chords[0]).join(' ');

  it.each([['1,2'], ['1, 2'], ['1 2'], ['1-2']])('%s is kept for both times, then the third', (n) => {
    const c = score(n, '3');
    expect(c.sections[0].bars[1]).toMatchObject({ ending: 1, endings: [1, 2], repeatEnd: true });
    expect(c.sections[0].bars[2]).toMatchObject({ ending: 3 });
    expect(c.sections[0].bars[2]).not.toHaveProperty('endings');
    // What Follow counts.
    expect(played(c)).toBe('C G C G C F A');
    expect(roadIssue(c)).toBeNull();
  });

  it('alone, it is played both times; and "2, 3" after the first', () => {
    expect(played(score('1,2'))).toBe('C G C G F A');
    expect(roadIssue(score('1,2'))).toBeNull();
    const last = parseMusicXml(doc([M(1, start(0) + '<barline location="left"><repeat direction="forward"/></barline>' + H('C') + N()) + M(2, volta('1', H('G') + N())) + M(3, volta('2,3', H('F') + N())) + M(4, H('A') + N())]));
    expect(played(last)).toBe('C G C F C F A');
  });

  it('written out in full, copied, cut and taken off: never one number left behind', () => {
    const c = score('1,2', '3');
    expect(JSON.stringify(writtenOut(c).chart)).not.toContain('ending');
    expect(hasRoad(c)).toBe(true);
    expect(copySection(c, 0).sections[1].bars[1]).toMatchObject({ ending: 1, endings: [1, 2] });
    const b = c.sections[0].bars[1];
    expect([onBar(b, 'one'), onBar(b, 'two')]).toEqual([true, true]);
    expect(toggleRoad(b, 'one')).toMatchObject({ ending: 2 });
    expect(toggleRoad(b, 'one').endings).toBeUndefined();
    const off = toggleRoad(toggleRoad(b, 'one'), 'two');
    expect([off.ending, off.endings]).toEqual([undefined, undefined]);
    // The bar goes: the third ending is just what comes after.
    expect(JSON.stringify(dropBar(c, 0, 1))).not.toContain('ending');
  });
});
