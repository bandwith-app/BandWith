import { describe, expect, it } from 'vitest';
import { normalizeLyrics, parseLine, serializeLine, setWordChord, setWordChordAt } from '../songFormat';
import { chordRow } from '../lyrics';

/**
 * A line of chords only ("♪ [A] [E/A]  [D] | [E]  x2") in the chord editor:
 * its chords are the line's chords, never sitting on "♪", "|" or "x2" as if
 * they were words, and an edit keeps its bars, gaps and repeat note.
 */
const GAPS = '♪ [A] [E/A]  [D]  [E/A] [A]  [D]';
const BARS = '♪ [A] | [D] | [F#m]  x2';
const MIRAGE = '♪ [Esus] [E]  [E] [F#m]  x2';
const kinds = (line: string) => chordRow(line)?.map((p) => (p.kind === 'chord' ? p.chord : p.kind === 'note' ? p.text : p.kind));

describe('a line of chords only in the chord editor', () => {
  it('Tidy leaves it as written (no chord glued to "|" or "x2")', () => {
    const text = ['# Intro', GAPS, BARS, MIRAGE, '[Am] | [G]', '', '# Verse', '[C]Hello [G]again'].join('\n');
    expect(normalizeLyrics(text)).toBe(text);
  });

  it('reads as chords only: no "♪", "|" or "x2" word', () => {
    for (const line of [GAPS, BARS, MIRAGE]) {
      const m = parseLine(line);
      expect(m.words).toEqual([]);
      expect(m.tail).toEqual(chordRow(line)!.flatMap((p) => (p.kind === 'chord' ? [p.chord] : [])));
    }
  });

  it('saves back unchanged when nothing changed', () => {
    for (const line of [GAPS, BARS, MIRAGE]) expect(serializeLine(parseLine(line))).toBe(line);
  });

  it('changes, removes or adds one chord, keeping the bars, gaps and "x2"', () => {
    expect(setWordChordAt(MIRAGE, -1, 1, 'B')).toBe('♪ [Esus] [B]  [E] [F#m]  x2');
    expect(setWordChordAt(BARS, -1, 1, null)).toBe('♪ [A] | [F#m]  x2');
    expect(kinds(setWordChordAt(GAPS, -1, 2, null))).toEqual(['A', 'E/A', 'gap', 'E/A', 'A', 'gap', 'D']);
    expect(setWordChordAt(BARS, -1, 9, 'G')).toBe('♪ [A] | [D] | [F#m] [G]  x2');
    // The first chord of a bar goes: the bar line stays where it was.
    expect(setWordChordAt('♪ | [A] | [D] |', -1, 0, null)).toBe('♪ | [D] |');
  });

  it('the last chord out leaves no stray "♪"', () => {
    expect(setWordChordAt('♪ [A]', -1, 0, null)).toBe('');
    expect(setWordChord(BARS, -1, null)).toBe('');
  });

  it('a line with words keeps its chords at the end as before', () => {
    expect(setWordChord('[C]Hello', -1, 'G')).toBe('[C]Hello [G]');
    expect(setWordChordAt('[C]Hello [G]', -1, 0, null)).toBe('[C]Hello');
  });
});
