import { describe, expect, it } from 'vitest';
import { chose, NONE, readHabit, type Habit } from '../habit';
const run = (l: [string, 'lyrics' | 'structure' | 'score'][], h: Habit = NONE) => l.reduce((a, [s, v]) => { const r = chose(a.habit, s, v, 'lyrics'); return { habit: r.habit, learned: r.learned ?? a.learned }; }, { habit: h } as { habit: Habit; learned?: string });
describe('the view songs open on', () => {
  it('changes on the third different song', () => { expect(run([['a', 'structure'], ['b', 'structure']]).learned).toBeUndefined(); expect(run([['a', 'structure'], ['b', 'structure'], ['c', 'structure']]).learned).toBe('structure'); });
  it('counts songs, not taps', () => expect(run([['a', 'structure'], ['a', 'structure'], ['a', 'structure'], ['b', 'structure']]).learned).toBeUndefined());
  it('a look and back does not count', () => expect(run([['a', 'score'], ['a', 'lyrics'], ['b', 'score'], ['b', 'lyrics'], ['c', 'score']]).habit.songs).toEqual({ score: ['c'] }));
  it('a song counts for the view it was left on', () => expect(run([['a', 'score'], ['a', 'structure']]).habit.songs).toEqual({ structure: ['a'] }));
  it('after a no, that view is not proposed again', () => expect(run([['a', 'structure'], ['b', 'structure'], ['c', 'structure']], { songs: {}, no: ['structure'] }).learned).toBeUndefined());
  it('starts over when what was kept is broken', () => { expect(readHabit(null)).toEqual(NONE); expect(readHabit('{"x":1}')).toEqual(NONE); });
});
