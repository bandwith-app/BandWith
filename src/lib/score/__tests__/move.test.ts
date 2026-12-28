/**
 * How far the band's song is from its digital score's file is measured from what is there, never counted up:
 * the file's chords against the song's, else through what the song was when the file arrived.
 */
import { describe, expect, it } from 'vitest';
import type { SongChart } from '../../ireal';
import { transposeChord, transposeChart, transposeKey, transposeLyrics } from '../../transpose';
import { anchorOf, asAnchor, scoreMove, type SongNow } from '../move';

const chart = (chords: string, key?: string): SongChart => ({
  title: 't', composer: '', style: '', ...(key ? { key } : {}),
  sections: [{ label: 'A', bars: chords.split(' ').map((c) => ({ chords: [c] })) }],
}) as SongChart;
const words = (chords: string) => chords.split(' ').map((c) => `[${c}]la`).join(' ');
const song = (chords: string, key: string | null = null): SongNow => ({ key, chart: chords ? chart(chords) : null, lyrics: '' });
const up = (chords: string, by: number) => chords.split(' ').map((c) => transposeChord(c, by, false)).join(' ');
const FOLD = (n: number) => ((((n + 5) % 12) + 12) % 12) - 5;

/** The file's chords and key; the song as it was when the file arrived (the file's, unless told). */
const move = (file: string, now: SongNow, at: SongNow | null = song(file), fileKey?: string) => scoreMove(file ? chart(file, fileKey) : null, at && anchorOf(at), now);

const PROGRESSIONS = ['F G E- A- D- G', 'D- G C F E7 A-', 'D-7 G7 C^7 A7', 'G C D C G', 'C F G C', 'C G A- F', 'E- C G D', 'B- G D A'];
const BLUES = 'C7 C7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7';

describe('the file against the song', () => {
  it.each(PROGRESSIONS)('%s, moved any way, is read', (p) => {
    for (let by = -5; by <= 6; by++) expect(move(p, song(up(p, by)))).toBe(by);
  });

  it('12-bar blues in the twelve keys', () => {
    for (let by = -5; by <= 6; by++) expect(move(BLUES, song(up(BLUES, by)))).toBe(by);
  });

  it('a one-chord song and a two-chord vamp follow', () => {
    expect(move('G7', song(up('G7', 2)))).toBe(2);
    expect(move('G C G C', song('A D A D'))).toBe(2);
    expect(move('C F G C', song('F Bb C F'))).toBe(5);
  });

  it('two keys that fit the same: only the label picks between them', () => {
    expect(move('C F#', song('C F#', 'C'), song('C F#', 'C'), 'C')).toBe(0);
    expect(move('C F#', song('F# C', 'F#'), song('C F#', 'C'), 'C')).toBe(6);
    expect(move('C F#', song('C F#', 'D'), song('C F#', 'C'), 'C')).toBe(0);
  });

  it('bars added or removed, a chord changed here and there, repeats written out or not', () => {
    const p = 'C A- F G E- A- D- G C';
    expect(move(p, song(up('C A- F G E- A- D- G C C A- F G E- A- D- G C', 2)))).toBe(2);
    expect(move(`${p} ${p}`, song(up(p, -3)))).toBe(-3);
    expect(move(p, song(up('C A- F G E- F D- G C', 4)))).toBe(4);
    expect(move(p, song(up('C A- F G D- G C', 1)))).toBe(1);
  });

  it('a chart the band simplified', () => {
    expect(move('C^7 A-7 D-7 G7 C^7 F^7 B-7 E7', song(up('C A- D- G C F B- E', 2)))).toBe(2);
  });

  it('chords over the words only', () => {
    expect(move('G C D E-', { key: 'A', chart: null, lyrics: words('A D E F#-') })).toBe(2);
  });

  it('the label plays no part: wrong from the start, or put right', () => {
    expect(move('D G A', song('D G A', 'C'), song('D G A', 'C'))).toBe(0);
    expect(move('D G A', song('D G A', 'D'), song('D G A', 'C'))).toBe(0);
    expect(move('D G A', song('E A B', 'G'), song('D G A', 'C'))).toBe(2);
  });

  it('a label typed alone moves nothing until the chords move', () => {
    expect(move('F Bb C', song('F Bb C', 'G'))).toBe(0);
  });

  it('a new file in the original key while the band plays at +2', () => {
    expect(move('F Bb C', song('G C D', 'G'), song('G C D', 'G'), 'F')).toBe(2);
  });

  it('the same move by two admins is in the chords once', () => {
    expect(move('F Bb C', song('G C D', 'G'))).toBe(2);
  });
});

describe('through what the song was when the file arrived', () => {
  const at = song('G C D E-', 'G');

  it('a band arrangement the file doesn’t match: the moves since then', () => {
    const arranged = 'A- B7 E- C7 F^7';
    expect(move('G C D E-', song(arranged), song(arranged))).toBe(0);
    expect(move('G C D E-', song(up(arranged, 3)), song(arranged))).toBe(3);
  });

  it('keeps how far the song already was when the chart can no longer be read against the file', () => {
    const then = song('A D E F#-', 'A');
    expect(move('G C D E-', then, then)).toBe(2);
    // Rewritten since, still in the same place, and then moved up one.
    const rewritten = 'A D E F#- B- C#- D E';
    expect(move('G C D E-', song(rewritten, 'A'), then)).toBe(2);
    expect(move('G C D E-', song('B7 C7 E- G-', 'A'), then)).toBe(2);
  });

  it('a score with no chords: the song then against the song now', () => {
    expect(move('', song(up('G C D E-', 2), 'A'), at)).toBe(2);
    expect(move('', song('G C D E-', 'A'), at)).toBe(0);
  });

  it('no chords at all: the label', () => {
    expect(move('', song('', 'G'), song('', 'F'))).toBe(2);
    expect(move('', song('', 'D-'), song('', 'F'))).toBe(0);
    expect(move('', song('', 'G'), song('', null))).toBe(0);
  });

  it('nothing to compare, or nothing kept: the file as it is', () => {
    expect(move('', song(''), song(''))).toBe(0);
    expect(move('', song('A'), null)).toBe(0);
    expect(scoreMove(null, null, song('A', 'A'))).toBe(0);
  });

  it('a file added after the song was transposed, both in one save: the chords at the pick are kept', () => {
    // A score with no chords, picked while the song was in F, then moved up two.
    expect(move('', song('G C D', 'G'), song('F Bb C', 'F'))).toBe(2);
  });
});

describe('what a row or an app sends as the anchor', () => {
  it('is read only in its shape', () => {
    expect(asAnchor({ key: 'F', chart: ['F'], lyrics: [] })).toEqual({ key: 'F', chart: ['F'], lyrics: [] });
    expect(asAnchor({ key: null, chart: [], lyrics: ['Am', 'Chorus'] })).not.toBeNull();
    for (const bad of [null, 3, 'F', [], {}, { key: 2, chart: [], lyrics: [] }, { key: 'F', chart: 'F', lyrics: [] }, { key: 'F', chart: [1], lyrics: [] }]) expect(asAnchor(bad)).toBeNull();
  });
});

describe('an anchor written by the database', () => {
  it('its words in brackets that are no chord don’t count', () => {
    const at = { key: null, chart: [], lyrics: ['Chorus', 'F', 'Bridge', 'Bb', 'C7/E'] };
    expect(scoreMove(null, at, { lyrics: '[G]la [C]la [D7]la' })).toBe(2);
  });
});

describe('any order of writes: notes and chords stay in the same key', () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const chordOf = () => `${NOTES[rnd(12)]}${['', '', '-', '7'][rnd(4)]}`;

  it('400 songs, 12 writes each', () => {
    let checked = 0;
    for (let run = 0; run < 400; run++) {
      // Eight to sixteen chords, the roots mostly different: enough to be told apart from itself.
      let file = Array.from({ length: 8 + rnd(9) }, chordOf);
      const fileKey = file[0].replace('7', '');
      let chords = [...file];
      let key: string | null = fileKey;
      let lyrics = rnd(2) ? words(chords.join(' ')) : '';
      let withChart = !lyrics || !!rnd(2);
      const now = (): SongNow => ({ key, chart: withChart ? chart(chords.join(' ')) : null, lyrics });
      let at = anchorOf(now());
      /** How far the band plays from the file. */
      let off = 0;
      /** Chords put right since the file arrived: no more than one in eight, or nothing could tell it is the same song. */
      let put = 0;
      for (let step = 0; step < 12; step++) {
        const what = rnd(7);
        if (what <= 1) {
          // A transpose (a second admin's is one more of these).
          const by = 1 + rnd(11);
          off += by;
          chords = up(chords.join(' '), by).split(' ');
          if (lyrics) lyrics = transposeLyrics(lyrics, by, false);
          if (key) key = transposeKey(key, by);
        } else if (what === 2 && put < Math.floor(chords.length / 8)) {
          put++;
          // A wrong chord put right.
          chords[rnd(chords.length)] = transposeChord(chordOf(), off, false);
          if (lyrics) lyrics = words(chords.join(' '));
        } else if (what === 3) key = [null, 'C', 'F#-', NOTES[rnd(12)]][rnd(4)];
        else if (what === 4) chords = [...chords, ...chords.slice(0, 4)];
        else if (what === 5) {
          // Another file, in its own key.
          const fileUp = rnd(12);
          off = -fileUp;
          file = up(chords.join(' '), fileUp).split(' ');
          at = anchorOf(now());
          put = 0;
        } else if (lyrics) withChart = !withChart;
        const got = scoreMove(chart(file.join(' '), fileKey), at, now());
        expect({ run, step, got }).toEqual({ run, step, got: FOLD(off) });
        checked++;
      }
    }
    expect(checked).toBe(4800);
  });

  it('the real chart transpose too', () => {
    const p = chart('C^7 A-7 D-7 G7', 'C');
    for (let by = -5; by <= 6; by++) expect(scoreMove(p, anchorOf({ key: 'C', chart: p, lyrics: '' }), { key: transposeKey('C', by), chart: transposeChart(p, by), lyrics: '' })).toBe(by);
  });
});
