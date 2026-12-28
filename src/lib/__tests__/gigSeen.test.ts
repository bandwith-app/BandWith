import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { forgetGigsSeen, gigChanges, rememberGig, useGigChanges, type GigFacts } from '@/lib/gigSeen';
import { setDeviceAccount } from '@/lib/deviceAccount';

const facts = (over: Partial<GigFacts> = {}): GigFacts => ({ date: '2026-11-21', loadIn: '16:00', soundcheck: '16:30', show: '20:30', end: '', place: 'Glenwood Manor', sets: '', dress: 'Suits', meal: '', arrival: '', there: '', ...over });

beforeEach(() => {
  localStorage.clear();
  setDeviceAccount('leo');
});

describe('what changed since this phone last showed the gig', () => {
  it('nothing the first time, then only what is another one, until it is closed', () => {
    const { result, rerender } = renderHook(({ f }) => useGigChanges('g1', f), { initialProps: { f: facts() } });
    expect(result.current.changes).toEqual([]);
    rerender({ f: facts({ loadIn: '15:00', end: '23:30' }) });
    expect(result.current.changes).toEqual([
      { key: 'loadIn', before: '16:00', now: '15:00' },
      { key: 'end', before: '', now: '23:30' },
    ]);
    // Opened again without closing it: still there.
    expect(gigChanges('g1', facts({ loadIn: '15:00' }), 'leo')).toHaveLength(1);
    act(() => result.current.gotIt());
    expect(result.current.changes).toEqual([]);
    // Back as it was: that is a change too.
    rerender({ f: facts() });
    expect(result.current.changes).toHaveLength(2);
  });
  it('not on a page that is not theirs to read this way', () => {
    const { result } = renderHook(() => useGigChanges('g1', null));
    expect(result.current.changes).toEqual([]);
    expect(localStorage.length).toBe(0);
  });
  it('is one account\'s, and goes with it', () => {
    rememberGig('g1', facts(), 'leo');
    expect(gigChanges('g1', facts({ show: '21:00' }), 'marta')).toBeNull();
    forgetGigsSeen('leo');
    expect(gigChanges('g1', facts({ show: '21:00' }), 'leo')).toBeNull();
  });
  // Walk 7, F3: a phone that kept only the times learns the rest without calling it new.
  it('what an older version never kept is not a change; the next one is', () => {
    const { sets: _s, dress: _d, meal: _m, arrival: _a, there: _t, ...old } = facts();
    localStorage.setItem('bw-gig-seen:leo', JSON.stringify({ g1: { ...old, at: 1 } }));
    const { result, rerender } = renderHook(({ f }) => useGigChanges('g1', f), { initialProps: { f: facts() } });
    expect(result.current.changes).toEqual([]);
    rerender({ f: facts({ dress: 'All black' }) });
    expect(result.current.changes).toEqual([{ key: 'dress', before: 'Suits', now: 'All black' }]);
  });
  it('keeps the last 60', () => {
    for (let i = 0; i < 70; i++) rememberGig(`g${i}`, facts(), 'leo');
    expect(Object.keys(JSON.parse(localStorage.getItem('bw-gig-seen:leo')!))).toHaveLength(60);
  });
});
