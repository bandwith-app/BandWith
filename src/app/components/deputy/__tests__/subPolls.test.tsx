/** The sub's rehearsal polls: read once for the gigs still ahead, and never waited on for long. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { forgetSubPolls, useOpenPolls } from '../useOpenPolls';
import { listSubPolls } from '@/lib/services/rehearsalSubs';
import type { DeputyGig } from '@/lib/services/deputies';

vi.mock('@/lib/services/rehearsalSubs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/rehearsalSubs')>()), listSubPolls: vi.fn() }));

const booked = (id: string, event_date = '2099-01-05') => ({ id, token: `t-${id}`, status: 'available', event_date, event_type: 'gig', closed: false, event_cancelled: false, changes: [] }) as unknown as DeputyGig;
const poll = { poll_id: 'p', title: 'R', my_option_ids: [], answered: false, options: [{ id: 'o', date: '2099-01-02', start: null, end: null }] };

afterEach(() => {
  cleanup();
  forgetSubPolls();
  vi.useRealTimers();
  vi.mocked(listSubPolls).mockReset();
});

describe('useOpenPolls', () => {
  it('one read for a gig still ahead, shared by the next list loads; none for a past one', async () => {
    vi.mocked(listSubPolls).mockResolvedValue({ data: [poll], error: null });
    const hook = renderHook(({ gigs }) => useOpenPolls(gigs), { initialProps: { gigs: [booked('once'), booked('past', '2020-01-01')] } });
    await vi.waitFor(() => expect([...(hook.result.current?.open ?? [])]).toEqual(['once']));
    hook.rerender({ gigs: [booked('once'), booked('past', '2020-01-01')] });
    await act(async () => {});
    expect(vi.mocked(listSubPolls).mock.calls).toEqual([['t-once']]);
  });

  it('a call that hangs is waited on for a moment only; its late answer is a mark, and the order stands', async () => {
    vi.useFakeTimers();
    let answer!: (v: { data: (typeof poll)[]; error: null }) => void;
    vi.mocked(listSubPolls).mockReturnValue(new Promise((done) => (answer = done)));
    const gigs = [booked('slow')];
    const hook = renderHook(() => useOpenPolls(gigs));
    expect(hook.result.current).toBeNull();
    await act(async () => void vi.advanceTimersByTime(2000));
    expect([...hook.result.current!.open]).toEqual([]);
    expect([...hook.result.current!.late]).toEqual(['slow']);
    vi.useRealTimers();
    await act(async () => answer({ data: [poll], error: null }));
    await vi.waitFor(() => expect([...hook.result.current!.open]).toEqual(['slow']));
    expect([...hook.result.current!.first]).toEqual([]);
  });
});
