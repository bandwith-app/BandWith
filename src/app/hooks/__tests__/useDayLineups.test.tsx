import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useOutsideNames, useRereadOn } from '../useDayLineups';
import { lineupNames } from '@/lib/services/lineupNames';

vi.mock('@/lib/services/lineupNames', () => ({ lineupNames: vi.fn(async () => new Map([['sub', 'Ray C.']])) }));
beforeEach(() => vi.clearAllMocks());

describe('the lineups on Home’s right side follow a live change', () => {
  const start = (on: boolean) => {
    const reread = vi.fn();
    return { reread, ...renderHook(({ n, on: active }) => useRereadOn(n, active, reread), { initialProps: { n: 0, on } }) };
  };

  it('nothing is read again at the start, nor when nobody changed anything; an answer is, at once', () => {
    const { reread, rerender } = start(true);
    rerender({ n: 0, on: true });
    expect(reread).not.toHaveBeenCalled();
    rerender({ n: 1, on: true });
    expect(reread).toHaveBeenCalledTimes(1);
  });

  it('while something else is on screen (or on a phone) nothing is asked; on coming back, once', () => {
    const { reread, rerender } = start(false);
    rerender({ n: 1, on: false });
    rerender({ n: 2, on: false });
    expect(reread).not.toHaveBeenCalled();
    rerender({ n: 2, on: true });
    rerender({ n: 2, on: true });
    expect(reread).toHaveBeenCalledTimes(1);
  });
});

describe('a sub on the lineup by name', () => {
  const members = [{ user_id: 'me' }];
  const lineups = { gig: [{ userId: 'me' }, { userId: 'sub' }] };

  it('asks once for who is not in the band', async () => {
    const { result, rerender } = renderHook(({ l }) => useOutsideNames(true, l, members), { initialProps: { l: lineups } });
    await waitFor(() => expect(result.current.get('sub')).toBe('Ray C.'));
    rerender({ l: { ...lineups } });
    await act(async () => {});
    expect(lineupNames).toHaveBeenCalledTimes(1);
    expect(lineupNames).toHaveBeenCalledWith(['sub']);
  });

  it('asks nothing on a phone', () => {
    renderHook(() => useOutsideNames(false, lineups, members));
    expect(lineupNames).not.toHaveBeenCalled();
  });
});
