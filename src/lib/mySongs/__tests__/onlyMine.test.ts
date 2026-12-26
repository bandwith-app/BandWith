import { beforeEach, describe, expect, it } from 'vitest';
import { isOnlyMine, keepOnlyMine, mayAskAgain } from '../onlyMine';

beforeEach(() => localStorage.clear());

describe('songs I keep for me', () => {
  it('each song by itself, until one goes to a band', () => {
    keepOnlyMine('a');
    keepOnlyMine('b');
    expect([isOnlyMine('a'), isOnlyMine('b'), isOnlyMine('c')]).toEqual([true, true, false]);
    mayAskAgain('a');
    expect([isOnlyMine('a'), isOnlyMine('b')]).toEqual([false, true]);
  });

  it('what it can’t read asks again, and the oldest go first when they are many', () => {
    localStorage.setItem('bw-only-my-version', '{broken');
    expect(isOnlyMine('a')).toBe(false);
    for (let i = 0; i <= 500; i++) keepOnlyMine(`s${i}`);
    expect([isOnlyMine('s0'), isOnlyMine('s1'), isOnlyMine('s500')]).toEqual([false, true, true]);
  });
});
