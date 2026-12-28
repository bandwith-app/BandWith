// @vitest-environment jsdom
/** Walk 2-L1: a sub's answer with no signal was lost behind "Something went wrong". It is kept, sent later, and told the truth. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeputyGig } from '@/lib/services/deputies';

const server = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: { rpc: server.rpc, from: vi.fn(), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));

import { setDeviceAccount } from '@/lib/deviceAccount';
import { getPendingMutations, processSyncQueue, removeQueuedMutations, setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { subDroppedMessage } from '@/lib/offline/subAnswers';
import { DeputyGigCard } from '../DeputyGigsList';

const gig = {
  id: 'r1', token: 't1', status: 'pending', deputy_name: 'Sam Lee', role: 'Bass', fee: 200, currency: 'USD', reply_note: null, responded_at: null,
  band_name: 'Velvet Static', event_title: 'Jazz Brunch', event_type: 'gig', event_date: '2027-03-14', start_time: '11:00', end_time: '14:00',
  load_in_time: null, soundcheck_time: null, venue_name: null, venue_city: null, venue_address: null, event_cancelled: false, changes: [], before: {}, closed: false,
} as unknown as DeputyGig;
const offline = () => ({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' } });
const signal = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });

beforeEach(async () => {
  localStorage.clear();
  setDeviceAccount('me');
  setOfflineQueueUser('me');
  await removeQueuedMutations(() => true);
  signal(false);
  server.rpc.mockReset().mockResolvedValue(offline());
});
afterEach(() => {
  cleanup();
  signal(true);
});

const sayYes = async () => {
  render(<DeputyGigCard gig={gig} onChanged={() => {}} />);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'I\'m in' })));
};
/** The server once the signal is back: the spot as it is, and what it does with the answer. */
const back = (reply: object, view: object = { event_date: '2027-03-14' }) => {
  signal(true);
  server.rpc.mockReset().mockImplementation(async (fn: string) => ({ data: fn === 'bw_deputy_request_view' ? view : reply, error: null }));
};

describe('a sub answers with no signal', () => {
  it('is kept and says so, never "Something went wrong"', async () => {
    await sayYes();
    expect(await screen.findByText(/Saved on this device, sent when you’re back online/)).toBeInTheDocument();
    expect(screen.getByText('Not sent yet')).toBeInTheDocument();
    expect(screen.queryByText('Waiting for your answer')).toBeNull();
    expect(screen.queryByText(/Something went wrong/)).toBeNull();
    expect((await getPendingMutations()).map((m) => [m.type, m.payload.answer])).toEqual([['sub_answer', 'available']]);
  });

  it('is sent when the signal is back', async () => {
    await sayYes();
    back({ status: 'available' });
    expect(await processSyncQueue()).toMatchObject({ synced: 1, dropped: 0 });
    expect(server.rpc).toHaveBeenCalledWith('bw_deputy_request_reply', { p_token: 't1', p_answer: 'available', p_note: null });
  });

  it('the spot went meanwhile: told so', async () => {
    await sayYes();
    back({ status: 'cancelled', covered: true, closed: true });
    const res = await processSyncQueue();
    expect(subDroppedMessage(res.droppedMutations)).toBe('Jazz Brunch was already given to another sub, so your yes didn’t book you.');
    expect(await getPendingMutations()).toEqual([]);
  });

  it('the date moved meanwhile: not sent for the new one', async () => {
    await sayYes();
    back({ status: 'available' }, { event_date: '2027-03-21' });
    const res = await processSyncQueue();
    expect(subDroppedMessage(res.droppedMutations)).toMatch(/moved to a new date/);
    expect(server.rpc.mock.calls.filter(([fn]) => fn === 'bw_deputy_request_reply')).toHaveLength(0);
  });
});
