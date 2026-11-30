import { describe, expect, it } from 'vitest';
import { chordRow } from '../lyrics';
import { lineChords } from '../chordSync';
import { lineWords } from '../lineTiming';
import { stripChords } from '../songSuggestions';
import { lineKey } from '../personalNotes';

/**
 * A line of chords only ("♪ [A] [D] | [E]", songImport.ts writes the "♪"):
 * one compact row of chords, never a lone "♪" or a "|" read as words.
 * Every reader of the line agrees on the same parts (11-30, Mirage cleanup).
 */
const kinds = (line: string) => chordRow(line)?.map((p) => (p.kind === 'chord' ? p.chord : p.kind === 'note' ? `note:${p.text}` : p.kind));

describe('chordRow: a line of chords only', () => {
  it('reads the stored "♪ " line: chords, and a wider gap between bars (two spaces)', () => {
    expect(kinds('♪ [A] [E/A]  [D]  [E/A] [A]  [D]')).toEqual(['A', 'E/A', 'gap', 'D', 'gap', 'E/A', 'A', 'gap', 'D']);
  });

  it('reads "|" as a bar line, not a word', () => {
    expect(kinds('♪ [A] [E/A] | [D] | [F#m]')).toEqual(['A', 'E/A', 'bar', 'D', 'bar', 'F#m']);
    expect(kinds('[A]|[D]')).toEqual(['A', 'bar', 'D']);
    // The bars the band wrote at both ends stay (a chart line); a gap next to a bar adds nothing.
    expect(kinds('| [Am]  |  [G] |')).toEqual(['bar', 'Am', 'bar', 'G', 'bar']);
  });

  it('keeps a repeat note at the end ("x2")', () => {
    expect(kinds('♪ [Esus] [E]  [E] [F#m]  x2')).toEqual(['Esus', 'E', 'gap', 'E', 'F#m', 'note:x2']);
    expect(kinds('♪ [C] [G] (x4)')).toEqual(['C', 'G', 'note:(x4)']);
  });

  it('works without the "♪" too (chords typed alone on a line)', () => {
    expect(kinds('[Am] [G] [F]')).toEqual(['Am', 'G', 'F']);
  });

  it('is null for a line with words to sing, or with no chords', () => {
    expect(chordRow('[C]Paper boats on the [G]river')).toBeNull();
    expect(chordRow('♪ [A] Chi')).toBeNull();
    expect(chordRow('♪ (solo)')).toBeNull();
    expect(chordRow('♪ [Chorus]')).toBeNull();
    expect(chordRow('')).toBeNull();
  });
});

describe('the same line everywhere else', () => {
  it('Live: chord timing goes bar by bar, chords inside a bar share it', () => {
    const fr = (line: string) => lineChords(line).map((c) => [c.chord, c.k, c.frac]);
    const want = [
      ['A', 0, 0],
      ['E/A', 1, 0.125],
      ['D', 2, 0.25],
      ['E/A', 3, 0.5],
      ['A', 4, 0.625],
      ['D', 5, 0.75],
    ];
    expect(fr('♪ [A] [E/A]  [D]  [E/A] [A]  [D]')).toEqual(want);
    expect(fr('♪ [A] [E/A] | [D] | [E/A] [A] | [D]')).toEqual(want);
    // No bars marked: evenly over the line, as before.
    expect(fr('♪ [C] [F] [G] [C]').map((x) => x[2])).toEqual([0, 0.25, 0.5, 0.75]);
  });

  it('Live: adding bar lines is a chord change, the saved line timing stays valid', () => {
    expect(lineWords('♪ [A] | [D] | [E]')).toBe(lineWords('♪ [A] [D] [E]'));
  });

  it('suggestions: lyrics without chords drop the bar lines too', () => {
    expect(stripChords('♪ [A] | [D]\n[C]Paper boats')).toBe('Paper boats');
  });
});

describe('My notes on a line of chords only', () => {
  it('adding bar lines keeps the note on its line', () => {
    expect(lineKey('♪ [A] | [D]  x2')).toBe(lineKey('♪ [A] [D]  x2'));
  });
});
