import { describe, expect, it } from 'vitest';
import {
  FOLLOWING,
  PEEK_MS,
  expirePeek,
  followAgain,
  isFollowing,
  peek,
  peekSecondsLeft,
  stayHere,
  touchPeek,
  type FollowPeek,
} from './followPeek';

describe('follow with peek (live v2, plan L1)', () => {
  it('starts following', () => {
    expect(FOLLOWING).toEqual({ mode: 'following', until: null });
    expect(isFollowing(FOLLOWING)).toBe(true);
  });

  it('a member stepping on their own peeks for 8 s, then comes back by itself', () => {
    const s = peek(FOLLOWING, 1_000);
    expect(s).toEqual({ mode: 'peeking', until: 1_000 + PEEK_MS });
    expect(PEEK_MS).toBe(8_000);
    expect(isFollowing(s)).toBe(false);
    expect(expirePeek(s, 8_999)).toBe(s);
    expect(expirePeek(s, 9_000)).toEqual(FOLLOWING);
  });

  it('every new touch while peeking restarts the countdown', () => {
    const s = peek(FOLLOWING, 0);
    const again = peek(s, 5_000);
    expect(again.until).toBe(5_000 + PEEK_MS);
    const touched = touchPeek(again, 7_000);
    expect(touched.until).toBe(7_000 + PEEK_MS);
    expect(expirePeek(touched, 13_000)).toBe(touched);
  });

  it('a touch only restarts a peek: following or on your own it changes nothing', () => {
    expect(touchPeek(FOLLOWING, 5)).toBe(FOLLOWING);
    const own = stayHere(peek(FOLLOWING, 0));
    expect(touchPeek(own, 5)).toBe(own);
  });

  it('"Stay here" makes it sticky: no countdown until Follow is tapped', () => {
    const own = stayHere(peek(FOLLOWING, 0));
    expect(own).toEqual({ mode: 'own', until: null });
    expect(expirePeek(own, 1e12)).toBe(own);
    // Stepping while on your own keeps you on your own (no surprise jump back).
    expect(peek(own, 10)).toBe(own);
    expect(followAgain(own)).toEqual(FOLLOWING);
  });

  it('"Stay here" works from following too (the old "stop following")', () => {
    expect(stayHere(FOLLOWING).mode).toBe('own');
  });

  it('the length can be set (e.g. a longer peek on the iPad)', () => {
    expect(peek(FOLLOWING, 0, 3_000).until).toBe(3_000);
    // Never shorter than a second, never a bad number.
    expect(peek(FOLLOWING, 0, 0).until).toBe(1_000);
    expect(peek(FOLLOWING, 0, Number.NaN).until).toBe(PEEK_MS);
  });

  it('seconds left for the ring, rounded up, never below zero', () => {
    const s: FollowPeek = peek(FOLLOWING, 0);
    expect(peekSecondsLeft(s, 0)).toBe(8);
    expect(peekSecondsLeft(s, 2_100)).toBe(6);
    expect(peekSecondsLeft(s, 7_999)).toBe(1);
    expect(peekSecondsLeft(s, 9_000)).toBe(0);
    expect(peekSecondsLeft(FOLLOWING, 0)).toBe(0);
  });
});
