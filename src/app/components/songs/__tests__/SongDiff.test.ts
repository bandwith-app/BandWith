import { describe, expect, it } from 'vitest';
import { diffLines } from '@/lib/songSuggestions';
import { diffBlocks } from '../SongDiff';

const before = '# Verse 1\n[A]One\nTwo\n\n# Chorus\nThree\nFour\nFive\nSix';
describe('a song’s changes, as its page draws them', () => {
  it('keeps the changed line, one around it and its section’s name', () => {
    expect(diffBlocks(diffLines(before, before.replace('Five', 'Fifth')))).toEqual([
      { op: 'gap', lines: ['# Verse 1', '[A]One', 'Two'] },
      { op: 'same', lines: ['# Chorus'] },
      { op: 'gap', lines: ['Three'] },
      { op: 'same', lines: ['Four'] },
      { op: 'del', lines: ['Five'] },
      { op: 'add', lines: ['Fifth'] },
      { op: 'same', lines: ['Six'] },
    ]);
  });
  it('an empty line beside the change isn’t a part of its own', () => {
    expect(diffBlocks(diffLines(before, before.replace('Two', 'Second')))).toEqual([
      { op: 'same', lines: ['# Verse 1', '[A]One'] },
      { op: 'del', lines: ['Two'] },
      { op: 'add', lines: ['Second'] },
      { op: 'gap', lines: ['# Chorus', 'Three', 'Four', 'Five', 'Six'] },
    ]);
  });
  it('a chord alone marks its line', () => {
    expect(diffBlocks(diffLines(before, before.replace('[A]One', '[D]One'))).slice(0, 4)).toEqual([
      { op: 'same', lines: ['# Verse 1'] },
      { op: 'del', lines: ['[A]One'] },
      { op: 'add', lines: ['[D]One'] },
      { op: 'same', lines: ['Two'] },
    ]);
  });
});
