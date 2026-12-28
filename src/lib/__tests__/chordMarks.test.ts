/** Second walk, 2-D1: a mark on a line of chords never ends up inside a word. Made-up words. */
import { describe, expect, it } from 'vitest';
import { pastedLyrics } from '../songImport';
import { chordRow } from '../lyrics';

const names = { verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge' };
const W1 = 'Paper lanterns drifting low';
const W2 = 'over the sleepy harbour';

/** [chord line, words under it, ...]: what a sheet from the web or a chat looks like. */
const SHEETS: string[][] = [
  ['F    C    Dm   Bb  (x2)', W1],
  ['F    C    Dm   Bb x2', W1, 'Am        G       x2', W2],
  ['F    C    (2x)', W1],
  ['F    C    2x', W2],
  ['Am   F    x3', W1],
  ['Am   F  (x 2)', W1],
  ['Am   F   x 4', W2],
  ['N.C.       Am     F', W1],
  ['Am    F     N.C.', W2],
  ['Am  F  %', W1],
  ['Am  %  F  %', W2],
  ['| Am | F |', W1],
  ['|Am  |F   |  |', W1],
  ['|| Am | F ||  x2', W2],
  ['|: Am | F :|', W1],
  ['|: Am  F :| (x2)', W2],
  ['Am   F   /  /', W1],
  ['Am  -  F   x2', W1],
  ['C  G  (bis)', W2],
  ['Am F C G ./.', W1],
  ['DO    SOL    LA-   FA  (x2)', W1],
  ['(Am)  (F)  x2', W2],
  ['H    Em   (x2)', W1],
  ['Am                              x2', 'short one'],
];

/** The words of a stored line: chords out, then the mark at its end. */
const sung = (line: string) =>
  line
    .replace(/\[[^\]\s]{1,16}\]/g, '')
    .replace(/(?:\s+\(?(?:[x×]\s?\d+|\d+\s?[x×]|bis)\)?)+$/i, '')
    .replace(/\s+$/, '');

describe('marks on a line of chords', () => {
  it.each(SHEETS.map((s) => [s[0], s] as const))('%s: the words come out letter for letter', (_first, sheet) => {
    const lyrics = pastedLyrics(sheet.join('\n'), names).lyrics!;
    const lines = lyrics.split('\n').filter((l) => l && !l.startsWith('#'));
    const words = sheet.filter((_, i) => i % 2 === 1);
    // Padding between words where a chord sits past the end is not a letter.
    expect(lines.map((l) => sung(l).replace(/\s+/g, ' '))).toEqual(words);
    // No mark in brackets among the words.
    expect(lyrics).not.toMatch(/\[[^\]]*(?:x\d|\dx|%|\||:|\.\/|\/\/|bis)[^\]]*\]/i);
  });

  it('a repeat mark stays, at the end of its line', () => {
    expect(pastedLyrics(`F    C    Dm   Bb  (x2)\n${W1}`, names).lyrics).toMatch(/drif.*ing low +\(x2\)$/);
  });

  it('a line of chords alone keeps its marks, and is still a row of chords', () => {
    for (const line of ['Am F (x2)', 'Am % F %', '|: Am | F :|', '| Am |  | F |', 'N.C. Am x3', 'Am / / F']) {
      const lyrics = pastedLyrics(`${line}\n\n${W1}`, names).lyrics!;
      const row = lyrics.split('\n').find((l) => l.startsWith('♪'))!;
      expect(row, line).toBeTruthy();
      expect(chordRow(row), `${line} → ${row}`).not.toBeNull();
    }
  });
});
