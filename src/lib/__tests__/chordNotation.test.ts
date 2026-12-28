import { describe, expect, it } from 'vitest';
import { otherChordReading, pastedLyrics } from '../songImport';

// Walk D3. Made-up words only.
const NAMES = { verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge' };
const words = (...lines: string[]) => pastedLyrics(lines.join('\n'), NAMES);

describe('chords written other ways are read at paste', () => {
  it('Italian names with dashes for minor, over words', () => {
    const r = words('LA-       FA', 'Paper lanterns drifting', 'DO        SOL', 'over the kettle morning');
    expect(r.lyrics).toBe('[Am]Paper lant[F]erns drifting\n[C]over the k[G]ettle morning');
    expect(r.chordsRead).toEqual([{ from: 'LA-', to: 'Am' }, { from: 'FA', to: 'F' }, { from: 'DO', to: 'C' }, { from: 'SOL', to: 'G' }]);
  });
  it.each([
    ['Do  Sol  Lam  Fa', '♪ [C] [G] [Am] [F]'],
    ['Rem  Sol7  Do', '♪ [Dm] [G7] [C]'],
    ['FA#- SIb MIm7 DO/SOL', '♪ [F#m] [Bb] [Em7] [C/G]'],
    ['Fa diesis m   Si bemolle', '♪ [F#m] [Bb]'],
    ['do#m7  solb  la7', '♪ [C#m7] [Gb] [A7]'],
    ['Ré   Sol   Ré', '♪ [D] [G] [D]'],
    ['DO - SOL - LA- - FA', '♪ [C] [G] [Am] [F]'],
    ['Am - F - C - G', '♪ [Am] [F] [C] [G]'],
    ['Am-F-C', '♪ [Am] [F] [C]'],
    ['(Am)  (F)  (C)', '♪ [Am] [F] [C]'],
    ['| LA- | FA | x2', '♪ | [Am] | [F] | [x2]'],
    ['Hm  Em  Fis7', '♪ [Bm] [Em] [F#7]'],
    ['H7  E  A', '♪ [B7] [E] [A]'],
    ['B  F  Hm', '♪ [Bb] [F] [Bm]'],
    ['Cism  As  Es', '♪ [C#m] [Ab] [Eb]'],
  ])('%s', (typed, shown) => {
    expect(words(typed).lyrics).toBe(shown);
  });
  it('chords in round brackets among the words', () => {
    expect(words('(Am) Paper lanterns (F) drifting').lyrics).toBe('[Am]Paper lanterns [F]drifting');
  });
  it('a lone SOL counts once the text is clearly in Italian names', () => {
    expect(words('LA-  FA', 'drifting away', 'SOL', 'over the bay').lyrics).toBe('[Am]drift[F]ing away\n[G]over the bay');
  });
});

describe('sung words never become chords', () => {
  it.each([
    'La la la',
    'La La La',
    'LA LA LA',
    'La, la, la',
    'La - la - la',
    'La  la  la  la',
    'Si, si, si',
    'Si Si',
    'SI',
    'La',
    'Do',
    'Do Do Do',
    'Go Go Go',
    'Go',
    'Do re mi',
    'Mi fa male',
    'Si fa sera',
    'La mi fa',
    'La vida es así',
    'Sol y mar',
    'Sim',
    'Sim, sim',
    'Sim Sim Sim',
    'Dom',
    'Lab',
    'Fa la la la la',
    'Mi Mi',
    'Hm',
    'Hm hm hm',
    'Es',
    'As',
    'Es ist so weit',
    'Do you remember',
    'Si tu veux',
    'Lá lá lá',
    'Do, re, mi',
    '(Go) run to the river',
    '(La) paper boats',
    '(Do) you hear it (Go)',
    '(A) paper boat',
    'Paper boats (oh yeah)',
    '- La',
  ])('%s', (line) => {
    const r = words(line, 'and the river goes on');
    expect(r.lyrics).toBe(`${line}\nand the river goes on`);
    expect(r.chordsRead).toBeUndefined();
  });
  it('not even next to a text that is in Italian names', () => {
    const r = words('LA-  FA', 'drifting away', '', 'La la la', 'SI', 'Sim Sim');
    expect(r.lyrics).toContain('La la la\nSI\nSim Sim');
  });
  it('English chords stay as they were read before', () => {
    expect(words('Am      G', 'Paper boats').lyrics).toBe('[Am]Paper bo[G]ats');
    expect(words('Am      G', 'Paper boats').chordsRead).toBeUndefined();
    expect(words('B  F#  E').lyrics).toBe('♪ [B] [F#] [E]');
  });
});

describe('what the preview is told', () => {
  it('the text as it was, when the person keeps it', () => {
    const r = otherChordReading(words('LA-  FA', 'drifting away'));
    expect(r.lyrics).toBe('LA-  FA\ndrifting away');
    expect(otherChordReading(r).lyrics).toBe('[Am]drift[F]ing away');
  });
  it('a line that looks like chords and was not read', () => {
    const r = words('LA-  Fmaj7  then  SOL7  DO', 'drifting away');
    expect(r.chordsUnread).toEqual(['LA-  Fmaj7  then  SOL7  DO']);
  });
});
