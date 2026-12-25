import { describe, expect, it } from 'vitest';
import { addPhraseBar, barLen, carried, clear, cutBars, dropPhraseBar, fifthsOf, free, midi, moveNotes, phraseAt, pieces, pitchName, place, readPhrase, roomAt, snap, soundOf, spell, staffOf, total, toXml, type Note, type Staff } from './phrase';

const G: Staff = { bars: 2, beats: 4, type: 4, fifths: 1, clef: 'G' };
const put = (l: Note[], s: Staff, t: number, len: number, p = 32) => { const at = snap(l, s, t, len); return at == null ? l : place(l, s, { t: at, len, p }); };

describe('phrase', () => {
  it('follows the key', () => {
    expect(midi({ p: 31 }, 1)).toBe(66); expect(midi({ p: 31, a: 0 }, 1)).toBe(65); expect(midi({ p: 34 }, -1)).toBe(70);
    expect(pitchName({ t: 0, len: 12, p: 31 }, 1)).toBe('F♯4');
    expect([fifthsOf('G'), fifthsOf('A-'), fifthsOf('Bb'), fifthsOf('F#-'), fifthsOf('Eb-'), fifthsOf(undefined)]).toEqual([1, 0, -2, 3, -6, 0]);
    expect(spell(66, 1)).toEqual({ p: 31 }); expect(spell(65, 1)).toEqual({ p: 31, a: 0 }); expect(spell(61, 1)).toEqual({ p: 28, a: 1 }); expect(spell(61, -1)).toEqual({ p: 29, a: -1 });
    for (let f = -7; f <= 7; f++) for (let m = 30; m < 100; m++) expect(midi(spell(m, f), f)).toBe(m);
  });
  it('writes over, and leaves rests', () => {
    let l = put([], G, 0, 12); l = put(l, G, 12, 24); expect(free(l, G, 0)).toBe(36); expect(free(l, G, 1)).toBe(48);
    l = put(l, G, 18, 6); expect(l.map((n) => [n.t, n.len])).toEqual([[0, 12], [12, 6], [18, 6]]);
    expect(pieces(l, G)[0].map((p) => [p.t, p.len, !!p.note])).toEqual([[0, 12, true], [12, 6, true], [18, 6, true], [24, 24, false]]);
    expect(snap(l, G, 90, 12)).toBeNull();
    expect(clear(l, G, 0, 12)).toHaveLength(2);
  });
  it('ties over the bar line', () => {
    const l = put([], G, 42, 12), x = toXml(l, G, 'Sax'); expect(x.match(/<tie /g)).toHaveLength(2); expect(readPhrase(x)!.notes).toEqual(l);
  });
  it('keeps triplets whole', () => {
    let l = put([], G, 0, 4); expect(pieces(l, G)[0].map((p) => p.len)).toEqual([4, 8, 12, 24]);
    l = put(l, G, 4, 4); l = put(l, G, 8, 4); expect(toXml(l, G, 'x').match(/<tuplet type="st/g)).toHaveLength(2);
    expect(snap(l, G, 14, 4)).toBe(24); l = put(l, G, 4, 6); expect(l.map((n) => [n.t, n.len])).toEqual([[0, 4], [4, 4], [8, 4], [12, 6]]); expect(put(l, G, 6, 6).map((n) => n.t)).toEqual([6, 12]);
    let q = put([], G, 0, 8); q = put(q, G, 8, 8); q = put(q, G, 16, 8); expect(pieces(q, G)[0].map((p) => [p.len, p.tri?.size])).toEqual([[8, 24], [8, 24], [8, 24], [24, undefined]]);
    expect(snap(q, G, 28, 8)).toBe(36);
  });
  it('always adds up, and reads back what it wrote', () => {
    let seed = 7; const r = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    for (const s of [G, { ...G, beats: 3, bars: 4 }, { ...G, beats: 6, type: 8, fifths: -3 }, { ...G, beats: 12, type: 8 }, { ...G, beats: 5, bars: 1, clef: 'F' as const }, { ...G, beats: 2, type: 2 }]) for (let k = 0; k < 60; k++) {
      let l: Note[] = [];
      for (let i = 0; i < 25; i++) {
        const tri = s.type === 4 && r(3) === 0, len = tri ? [2, 4, 8][r(3)] : [3, 6, 9, 12, 18, 24, 36, 48][r(8)], g = free(l, s, r(s.bars)), t = r(2) && g != null ? g : r(total(s) / 3) * 3;
        l = r(6) ? put(l, s, t, len, 26 + r(14)) : clear(l, s, t, t + 12);
        const ps = pieces(l, s); ps.forEach((b, bar) => { let at = bar * barLen(s); for (const p of b) { expect(p.t).toBe(at); expect(p.len).toBeGreaterThan(0); at += p.len; } expect(at).toBe((bar + 1) * barLen(s)); });
      }
      const x = toXml(l, s, 'A & B'); expect(x).not.toMatch(/undefined|NaN/); expect(readPhrase(x)).toEqual({ notes: l, staff: staffOf(x), loses: false });
      expect(soundOf({ xml: x }).map((n) => [Math.round(n.t * 12), Math.round(n.d * 12), n.m])).toEqual(l.map((n) => [n.t, n.len, midi(n, s.fifths)]));
      for (const up of [1, -2, 5, 6, -5]) { const m = moveNotes(l, s, up); expect(m.notes.map((n) => midi(n, m.staff.fifths))).toEqual(l.map((n) => midi(n, s.fifths) + up)); }
    }
  });
  it('a sharp lasts the bar', () => { const l = [{ t: 0, len: 12, p: 28, a: 1 }]; expect(carried(l, G, 12, 28)).toBe(1); expect(carried(l, G, 48, 28)).toBeUndefined(); });
  it('drums: one line, no heights', () => { const s = { ...G, clef: 'drums' as const }, x = toXml([{ t: 0, len: 6, p: 30 }], s, 'Drums'); expect(x).toMatch(/staff-lines>1/); expect(soundOf({ xml: x })[0].m).toBeUndefined(); expect(staffOf(x)!.clef).toBe('drums'); });
  const file = '<score-partwise><part-list><score-part id="P1"><part-name>Tpt</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>2</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef><transpose><chromatic>-2</chromatic></transpose></attributes><note><rest/><duration>8</duration></note></measure><measure number="2"><print new-system="yes"/><harmony><root><root-step>C</root-step></root><kind>major</kind></harmony><note><pitch><step>D</step><octave>5</octave></pitch><duration>8</duration><voice>1</voice><type>whole</type><notations><articulations><accent/></articulations></notations></note></measure><measure number="3"><attributes><key><fifths>0</fifths></key></attributes><note><pitch><step>E</step><octave>5</octave></pitch><duration>8</duration><voice>1</voice><type>whole</type></note></measure></part></score-partwise>';
  it('cuts bars from a file, with their key', () => {
    const x = cutBars(file, 1, 1); expect(staffOf(x)).toMatchObject({ bars: 1, fifths: 2, tr: -2 }); expect(x).not.toMatch(/harmony|<print/); expect(readPhrase(x)).toMatchObject({ loses: true, notes: [{ t: 0, len: 48, p: 36 }] }); expect(soundOf({ xml: x })[0].m).toBe(72);
    expect(staffOf(cutBars(file, 2, 1))!.fifths).toBe(0); expect(readPhrase(cutBars(file, 1, 2))).toBeNull();
  });
  it('gains and loses bars with the chart', () => {
    const l = [{ t: 0, len: 12, p: 30 }, { t: 48, len: 12, p: 31 }], ph = { xml: toXml(l, G, 'x'), bars: 2, name: 'x' };
    expect(readPhrase(dropPhraseBar(ph, 0)!.xml)).toMatchObject({ notes: [{ t: 0, p: 31 }], staff: { bars: 1, fifths: 1 } }); expect(readPhrase(dropPhraseBar(ph, 1)!.xml)!.notes).toEqual([l[0]]);
    expect(readPhrase(addPhraseBar(ph, 0).xml)!.notes.map((n) => n.t)).toEqual([0, 96]); expect(dropPhraseBar({ ...ph, bars: 1 }, 0)).toBeUndefined();
    const bars = [{}, { phrase: ph }, {}, {}, { phrase: ph }]; expect(roomAt(bars, 1)).toBe(3); expect([0, 1, 2, 3, 4].map((j) => phraseAt(bars, j))).toEqual([-1, 1, 1, -1, 4]);
  });
});
