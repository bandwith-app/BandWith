/** Trial, Dec 29: the sub's dates for a gig's rehearsal still offered the ones that had passed. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const srv = vi.hoisted(() => ({ polls: [] as unknown[], answer: vi.fn(async (..._a: unknown[]) => ({ data: null, error: null })) }));
vi.mock('@/lib/services/rehearsalSubs', () => ({
  getRehearsalExtras: async () => ({ data: null }),
  listSubPolls: async () => ({ data: srv.polls }),
  answerSubPoll: srv.answer,
}));

import { DeputyGigCard } from '../DeputyGigsList';
import { forgetSubPolls } from '../useOpenPolls';
import type { DeputyGig } from '@/lib/services/deputies';

afterEach(() => {
  cleanup();
  forgetSubPolls();
});

const gig = {
  id: 'r1', token: 't1', status: 'available', deputy_name: 'Sam Rivera', role: 'Bass', fee: null, currency: 'USD', reply_note: null, responded_at: null,
  band_name: 'The Hudson Line', event_title: 'Wedding', event_type: 'gig', event_date: '2099-01-05', start_time: '19:00', end_time: '21:00',
  load_in_time: null, soundcheck_time: null, venue_name: 'Blackbox Studios', venue_city: 'Queens', venue_address: null, event_cancelled: false,
  changes: [], before: {}, closed: false, setlist: [],
} as unknown as DeputyGig;
const day = (id: string, date: string) => ({ id, date, start: '19:00', end: null });
const show = async (options: ReturnType<typeof day>[]) => {
  srv.polls = [{ poll_id: 'p1', title: 'Rehearsal', options, my_option_ids: ['gone'], answered: true }];
  render(<DeputyGigCard gig={gig} onChanged={() => {}} />);
  await act(async () => {});
};

describe('a sub’s dates for a rehearsal', () => {
  it('only the dates left are offered; what was said of a passed one goes with the answer', async () => {
    await show([day('gone', '2020-01-02'), day('left', '2099-01-02')]);
    const group = within(screen.getByRole('group', { name: 'When can you rehearse?' }));
    expect(group.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(group.getByRole('button'));
    await act(async () => void fireEvent.click(group.getByRole('button', { name: 'Send my dates' })));
    expect(srv.answer).toHaveBeenCalledWith('t1', 'p1', ['gone', 'left']);
  });
  it('every date gone: nothing is asked', async () => {
    await show([day('gone', '2020-01-02')]);
    expect(screen.queryByText('When can you rehearse?')).toBeNull();
  });
});
