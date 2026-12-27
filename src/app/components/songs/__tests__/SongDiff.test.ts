import { describe, expect, it } from 'vitest';
import { diffLines } from '@/lib/songSuggestions';
import { changedInLine } from '@/lib/songChanges';
import { blockChanges, diffBlocks } from '../SongDiff';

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

describe('inside a changed line, what isn’t the same', () => {
  const of = (a: string, b: string) => {
    const c = changedInLine(a, b);
    return [[...c.from.words], [...c.from.chords], [...c.to.words], [...c.to.chords]];
  };
  it('a chord changed over the same word: only the chord', () => expect(of('[G]On the [D]water', '[G]On the [Em]water')).toEqual([[], [1], [], [1]]));
  it('a chord added: only the new one', () => expect(of('On the [D]water', '[G]On the [D]water')).toEqual([[], [], [], [0]]));
  it('a chord moved to another word: gone there, new here', () => expect(of('[G]On the water', 'On the [G]water')).toEqual([[], [0], [], [0]]));
  it('a word replaced under the same chord: the word alone', () => expect(of('On the [D]water', 'On the [D]river')).toEqual([[2], [], [2], []]));
  it('a word added in the middle', () => expect(of('On the water', 'On the black water')).toEqual([[], [], [2], []]));
  it('a row of chords', () => expect(of('[G] [D] [C]', '[G] [Em] [C]')).toEqual([[], [1], [], [1]]));
  it('the lines pair with the ones they stand for, a new one is only new', () => {
    const blocks = diffBlocks(diffLines('On the water', 'One more light\nOn the river'));
    const [was, now] = blockChanges(blocks);
    expect([...was!.keys()]).toEqual(['0:0']);
    expect([...now!.keys()]).toEqual(['0:1']);
  });
});
