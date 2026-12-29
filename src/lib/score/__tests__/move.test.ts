/**
 * How far the band's song is from its digital score's file is measured from what is there, never counted up: from
 * the file to what the song was when it arrived, and from there to the song now. Notes move only when the key and
 * the chords say the same; anything less and they stay as written.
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
const moved = (key: string, by: number) => transposeKey(key, by);

/** The file's chords and key; the song as it was when the file arrived (the file's, unless told). */
const move = (file: string, fileKey: string | null, now: SongNow, at: SongNow | null = song(file, fileKey)) =>
  scoreMove(file ? chart(file, fileKey ?? undefined) : null, at && anchorOf(at), now);

const PROGRESSIONS = ['F G E- A- D- G', 'D- G C F E7 A-', 'D-7 G7 C^7 A7', 'G C D C G', 'C F G C', 'C G A- F', 'E- C G D', 'B- G D A'];
const BLUES = 'C7 C7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7';

describe('the key and the chords say the same', () => {
  it.each(PROGRESSIONS)('%s, moved any way, is followed', (p) => {
    for (let by = -5; by <= 6; by++) expect(move(p, 'C', song(up(p, by), moved('C', by)))).toBe(by);
  });

  it('12-bar blues in the twelve keys', () => {
    for (let by = -5; by <= 6; by++) expect(move(BLUES, 'C', song(up(BLUES, by), moved('C', by)))).toBe(by);
  });

  it('a one-chord song and a two-chord vamp follow', () => {
    expect(move('G7', 'G', song(up('G7', 2), 'A'))).toBe(2);
    expect(move('G C G C', 'G', song('A D A D', 'A'))).toBe(2);
  });

  it('a minor song under its relative major’s signature', () => {
    expect(move('A- G F E', 'C', song('B- A G F#', 'B-'), song('A- G F E', 'A-'))).toBe(2);
  });

  it('bars added or removed, a chord changed here and there, repeats written out or not', () => {
    const p = 'C A- F G E- A- D- G C';
    expect(move(p, 'C', song(up('C A- F G E- A- D- G C C A- F G E- A- D- G C', 2), 'D'))).toBe(2);
    expect(move(`${p} ${p}`, 'C', song(up(p, -3), 'A'))).toBe(-3);
    expect(move(p, 'C', song(up('C A- F G E- F D- G C', 4), 'E'))).toBe(4);
  });

  it('a chart the band simplified, and chords over the words only', () => {
    expect(move('C^7 A-7 D-7 G7 C^7 F^7 B-7 E7', 'C', song(up('C A- D- G C F B- E', 2), 'D'))).toBe(2);
    expect(move('G C D E-', 'G', { key: 'A', chart: null, lyrics: words('A D E F#-') })).toBe(2);
  });

  it('a file added in its own key to a song already elsewhere, then moved again', () => {
    const then = song('G C D E-', 'G');
    expect(move('F Bb C D-', 'F', then, then)).toBe(2);
    expect(move('F Bb C D-', 'F', song('A D E F#-', 'A'), then)).toBe(4);
  });
});

describe('one witness alone moves nothing', () => {
  it('a label typed or put right', () => {
    expect(move('F Bb C', 'F', song('F Bb C', 'G'))).toBe(0);
    expect(move('D G A', 'D', song('D G A', 'D'), song('D G A', 'C'))).toBe(0);
  });

  it('chords that moved under the same label, or a label that moved another way', () => {
    expect(move('F Bb C', 'F', song('G C D', 'F'))).toBe(0);
    expect(move('F Bb C', 'F', song('G C D', 'Bb'))).toBe(0);
  });

  it('chords and a key the file can’t be checked against: the moves since it arrived still count', () => {
    const arranged = 'A- B7 E- C7 F^7';
    expect(move('G C D E-', 'G', song(arranged, 'G'), song(arranged, 'G'))).toBe(0);
    expect(move('G C D E-', 'G', song(up(arranged, 3), 'Bb'), song(arranged, 'G'))).toBe(3);
  });

  it('a file in another key the chords can’t confirm, then the band moves: the file’s key, never a third', () => {
    const then = song('A- B7 E- C7 F^7', 'A-');
    expect(move('G C D E-', 'G', then, then)).toBe(0);
    expect(move('G C D E-', 'G', song(up('A- B7 E- C7 F^7', 2), 'B-'), then)).toBe(0);
  });

  it('a file followed at upload, then a move the chords can’t confirm: back to the file’s key, not the one it stood in', () => {
    const then = song('G C D E-', 'G');
    expect(move('F Bb C D-', 'F', then, then)).toBe(2);
    expect(move('F Bb C D-', 'F', song('B7 C7 E- G-', 'A'), then)).toBe(0);
  });

  it('a part that sits in two places in the file says nothing', () => {
    // The whole file has C F G C as it is, and again a tone up.
    expect(move('C F G C A- E- D G A D', 'C', song('D G A D', 'D'), song('D G A D', 'D'))).toBe(0);
  });

  it('a chart rewritten past reading, the key moved: nothing', () => {
    expect(move('C F G C', 'C', song('F# C#- E B', 'D'), song('C F G C', 'C'))).toBe(0);
  });
});

describe('a key missing on a side: only the whole sequence, transposed exactly', () => {
  it.each(PROGRESSIONS)('%s', (p) => {
    for (let by = -5; by <= 6; by++) expect(move(p, null, song(up(p, by)))).toBe(by);
  });

  it('too short to say, or not exact', () => {
    expect(move('G7', null, song('A7'))).toBe(0);
    expect(move('G C', null, song('A D'))).toBe(0);
    expect(move('C F G C', null, song('D G A D C F'))).toBe(0);
  });

  it('a song whose label was taken away stays where it was measured', () => {
    expect(move('F Bb C D-', 'F', song('G C D E-'), song('F Bb C D-', 'F'))).toBe(2);
  });
});

describe('no chords on either side', () => {
  it('the label alone, since the file arrived', () => {
    expect(move('', null, song('', 'G'), song('', 'F'))).toBe(2);
    expect(move('', null, song('', 'D-'), song('', 'F'))).toBe(0);
    expect(move('', null, song('', 'G'), song('', null))).toBe(0);
  });

  it('a file is never moved by the label it was added under', () => {
    expect(scoreMove(chart('', 'C'), anchorOf(song('', 'D')), song('', 'D'))).toBe(0);
  });

  it('a chorded score and a song of words: the label, once the file’s key agreed with it', () => {
    expect(move('C F G C', 'C', song('', 'D'), song('', 'C'))).toBe(2);
    expect(move('C F G C', 'C', song('', 'D'), song('', 'D'))).toBe(0);
    expect(move('C F G C', 'C', song('', 'E'), song('', 'D'))).toBe(0);
    // The file has no key: nothing showed the label was right.
    expect(move('C F G C', null, song('', 'D'), song('', 'C'))).toBe(0);
  });

  it('a score of notes alone, its key another than the label it was added under: it stays', () => {
    expect(scoreMove(chart('', 'F'), anchorOf(song('', 'G')), song('', 'A'))).toBe(0);
    expect(scoreMove(chart('', 'F'), anchorOf(song('', 'F')), song('', 'A'))).toBe(4);
  });

  it('a score with no chords: the song then against the song now, with its key', () => {
    const at = song('G C D E-', 'G');
    expect(move('', null, song(up('G C D E-', 2), 'A'), at)).toBe(2);
    expect(move('', null, song('G C D E-', 'A'), at)).toBe(0);
    // Picked in the song before it was moved, both saved at once.
    expect(move('', null, song('G C D', 'G'), song('F Bb C', 'F'))).toBe(2);
  });
});

describe('without an anchor (a database without 346)', () => {
  it('the file against the song, the same two witnesses', () => {
    expect(move('F Bb C', 'F', song('G C D', 'G'), null)).toBe(2);
    expect(move('F Bb C', 'F', song('G C D', 'F'), null)).toBe(0);
    expect(move('', 'F', song('', 'G'), null)).toBe(0);
    expect(scoreMove(null, null, song('A', 'A'))).toBe(0);
  });
});

// The fourth review's cases: a chart that covers another section of the same song is not a transposition.
describe('a chart of another part of the song', () => {
  const V = 'C G A- F C G A- F';
  const CH = 'F G C A- F G C C';
  const NOTHING: [string, string, string, string][] = [
    ['only the chorus', `${V} ${CH}`, 'C', CH],
    ['a bridge the file hasn’t', `${V} ${CH}`, 'C', 'D- G C C D- G C C'],
    ['a bridge IV-V elsewhere', 'C F G C C F G C', 'C', 'D G A D'],
    ['verse only, file is the chorus', 'F G C C F G C C', 'C', 'C F G G C F G G'],
    ['verse I-V, chart the chorus IV-I', 'G D G D G D G D', 'G', 'C G C G C G C G'],
    ['chorus only, chart the verse', 'A- F C G A- F C G', 'C', 'E- C G D E- C G D'],
    ['an intro vamp', 'A D A D', 'A', 'E A E A'],
    ['an intro, then the pre-chorus', 'E A E A', 'E', 'B E B E'],
    ['the last chorus of a song that goes up', 'C F G C C F G C D G A D D G A D', 'C', 'D G A D'],
    ['a chord sequence under one label', 'G D G D C C', 'C', 'C F C F'],
    ['a solo section', 'A7 D7 A7 D7', 'E', 'E7 A7 E7 A7 E7 A7 B7'],
    ['one chord change, another one', 'C G', 'C', 'G C'],
    ['parallel minor', 'C F G C', 'C', 'C- F- G C-'],
  ];
  it.each(NOTHING)('%s: nothing moved, nothing moves', (_, file, key, now) => {
    const then = song(now, key);
    expect(move(file, key, then, then)).toBe(0);
    expect(move(file, key, then, null)).toBe(0);
  });

  it('a chart replaced by another section, the label the same', () => {
    expect(move('G D G D', 'C', song('G C G C', 'C'), song('C F C F', 'C'))).toBe(0);
    expect(move('', null, song('G C G C', 'C'), song('C F C F', 'C'))).toBe(0);
    expect(move('', null, song('C G A- F A- G C F', 'C'), song('F C F C', 'C'))).toBe(0);
    expect(move('', null, song('G A D B- G A D D', 'G'), song('C D G E- C D G G', 'G'))).toBe(0);
  });

  it('capo shapes over the words under the sounding label', () => {
    const at = { key: 'Bb', chart: null, lyrics: words('G C D G') };
    expect(move('Bb Eb F Bb', 'Bb', at, at)).toBe(0);
    expect(move('Bb Eb F Bb', 'Bb', at, null)).toBe(0);
  });

  it('letters in brackets that name sections', () => {
    const at = { key: 'E', chart: null, lyrics: '[A]x [B]y [A]z [C]w' };
    expect(move('E A E B', 'E', at, at)).toBe(0);
  });

  it('when the band did move and only the label can tell: it stays', () => {
    expect(move('C G C G', 'C', song('G D G D', 'D'), song('F C F C', 'C'))).toBe(2);
    expect(move('C G C G', 'C', song('B7 E7 B7 E7', 'D'), song('F C F C', 'C'))).toBe(0);
  });

  it('4000 songs, a score of verse and chorus, a chart of the bridge: never a wrong answer', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const DIATONIC = ['C', 'D-', 'E-', 'F', 'G', 'A-'];
    const loop = () => {
      const out: string[] = [];
      while (out.length < 4) {
        const c = DIATONIC[rnd(6)];
        if (c !== out[out.length - 1]) out.push(c);
      }
      return out.join(' ');
    };
    const wrong: unknown[] = [];
    for (let run = 0; run < 4000; run++) {
      const [verse, chorus, bridge] = [loop(), loop(), loop()];
      const file = `${verse} ${verse} ${chorus} ${chorus}`;
      /** Every interval, 0 among them. */
      const by = run % 12;
      const [then, now] = [song(bridge, 'C'), song(up(bridge, by), moved('C', by))];
      // Added to the bridge's chart and moved since; added to the whole song, the chart since replaced by the bridge moved.
      for (const at of [then, song(file, 'C'), null]) {
        const got = move(file, 'C', now, at);
        if (got !== 0 && got !== FOLD(by)) wrong.push({ run, by, verse, chorus, bridge, got });
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('what a row or an app sends as the anchor', () => {
  it('is read only in its shape', () => {
    expect(asAnchor({ key: 'F', chart: ['F'], lyrics: [] })).toEqual({ key: 'F', chart: ['F'], lyrics: [] });
    expect(asAnchor({ key: null, chart: [], lyrics: ['Am', 'Chorus'] })).not.toBeNull();
    for (const bad of [null, 3, 'F', [], {}, { key: 2, chart: [], lyrics: [] }, { key: 'F', chart: 'F', lyrics: [] }, { key: 'F', chart: [1], lyrics: [] }]) expect(asAnchor(bad)).toBeNull();
  });

  it('its words in brackets that are no chord don’t count', () => {
    const at = { key: 'F', chart: [], lyrics: ['Chorus', 'F', 'Bridge', 'Bb', 'C7/E'] };
    expect(scoreMove(null, at, { key: 'G', lyrics: '[G]la [C]la [D7]la' })).toBe(2);
  });
});

describe('any order of writes, the app moving key and chords together', () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const chordOf = () => `${NOTES[rnd(12)]}${['', '', '-', '7'][rnd(4)]}`;

  it('400 songs, 12 writes each: the band’s key or the file’s, never another', () => {
    let checked = 0;
    /** Moved, but the chords could no longer say so: the file's key, the safe answer. */
    let stayed = 0;
    for (let run = 0; run < 400; run++) {
      // Eight to sixteen chords, the roots mostly different: enough to be told apart from itself.
      let chords = Array.from({ length: 8 + rnd(9) }, chordOf);
      let file = [...chords];
      let key = chords[0].replace('7', '');
      let fileKey = key;
      let lyrics = rnd(2) ? words(chords.join(' ')) : '';
      let withChart = !lyrics || !!rnd(2);
      const now = (): SongNow => ({ key, chart: withChart ? chart(chords.join(' ')) : null, lyrics });
      let at = anchorOf(now());
      /** How far the band plays from the file. */
      let off = 0;
      /** Chords put right since the file arrived: no more than one in eight, or nothing could tell it is the same song. */
      let put = 0;
      for (let step = 0; step < 12; step++) {
        const what = rnd(5);
        if (what <= 1) {
          // A transpose (a second admin's is one more of these).
          const by = 1 + rnd(11);
          off += by;
          chords = up(chords.join(' '), by).split(' ');
          if (lyrics) lyrics = transposeLyrics(lyrics, by, false);
          key = transposeKey(key, by);
        } else if (what === 2 && put < Math.floor(chords.length / 8)) {
          put++;
          // A wrong chord put right.
          chords[rnd(chords.length)] = transposeChord(chordOf(), off, false);
          if (lyrics) lyrics = words(chords.join(' '));
        } else if (what === 3) chords = [...chords, ...chords.slice(0, 4)];
        else if (what === 4) {
          // Another file, in its own key.
          const fileUp = rnd(12);
          off = -fileUp;
          file = up(chords.join(' '), fileUp).split(' ');
          fileKey = transposeKey(key, fileUp);
          at = anchorOf(now());
          put = 0;
        } else if (lyrics) withChart = !withChart;
        const got = scoreMove(chart(file.join(' '), fileKey), at, now());
        if (got !== FOLD(off)) {
          expect({ run, step, got }).toEqual({ run, step, got: 0 });
          stayed++;
        }
        checked++;
      }
    }
    expect(checked).toBe(4800);
    expect(stayed).toBeLessThan(480);
  });

  it('the real chart transpose too', () => {
    const p = chart('C^7 A-7 D-7 G7', 'C');
    for (let by = -5; by <= 6; by++) expect(scoreMove(p, anchorOf({ key: 'C', chart: p, lyrics: '' }), { key: transposeKey('C', by), chart: transposeChart(p, by), lyrics: '' })).toBe(by);
  });
});

describe('no chords in the song when the file arrived', () => {
  const none = { key: 'F', chart: [], lyrics: [] };
  const F = 'F Bb C7 D- Bb C';

  it('chords added later: a label set wrong moves nothing, on a file without chords', () => {
    expect(scoreMove(chart('', 'F'), none, song(F, 'G'))).toBe(0);
    expect(scoreMove(chart('', 'F'), none, { key: 'G', lyrics: words(F) })).toBe(0);
  });

  it('only the file’s own chords can say then', () => {
    expect(scoreMove(chart(F, 'F'), none, song(up(F, 2), 'G'))).toBe(2);
    expect(scoreMove(chart(F, 'F'), none, song(F, 'G'))).toBe(0);
  });

  it('chords taken away since: the label alone moves nothing', () => {
    expect(scoreMove(chart('', 'F'), anchorOf(song(F, 'F')), song('', 'G'))).toBe(0);
  });
});

describe('a chart stored with holes, as old ones are', () => {
  it.each([
    ['no sections', { title: 't' }, []],
    ['a section with no bars', { title: 't', sections: [{ label: 'A' }, null] }, []],
    ['a bar with no chords', { title: 't', sections: [{ bars: [{}, null, { chords: ['G', null, 'C'] }] }] }, ['G', 'C']],
  ])('%s: what is there is read, nothing breaks', (_, c, chords) => {
    const now = { key: 'G', chart: c as unknown as SongChart, lyrics: '' };
    expect(anchorOf(now).chart).toEqual(chords);
    expect(() => scoreMove(chart('G C D G', 'G'), anchorOf(song('G C D G', 'G')), now)).not.toThrow();
  });
});
