/**
 * Review of 12-20 #118(b) (H1, M2, L4): the fee sheet's expected fee is the one it
 * loaded, not the live one; it moves only to our own stored fee or to the fresh fee
 * after a refused save; and the reset after "Changed elsewhere" runs once.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

const db = { fee: 1000 as number | null };
const rpc = vi.fn(async (name: string, args: any) => {
  if (name === 'bw_set_event_fee') {
    if (db.fee !== args.p_expected) return { data: 0, error: null };
    db.fee = args.p_fee;
    return { data: 1, error: null };
  }
  if (name === 'bw_event_private') return { data: [{ event_id: 'g1', private: { fee: db.fee, payment_status: 'pending' } }], error: null };
  return { data: null, error: null };
});
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: any[]) => (rpc as any)(...a) } }));
const updateEvent = vi.fn(async (..._a: unknown[]): Promise<{ data: unknown; error: unknown }> => ({ data: {}, error: null }));
vi.mock('@/lib/services/events', () => ({ updateEvent: (...a: unknown[]) => updateEvent(...a) }));
vi.mock('@/lib/offline/syncQueue', () => ({ enqueueMutation: vi.fn() }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: [] }, isAdmin: true }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ data: null, error: null })),
}));

import { OverviewEditSheets } from '../OverviewEditSheets';
import { useOverviewEdit } from '../useOverviewEdit';

const loaded = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Hudson Valley Wedding', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-06', time: '17:00', timeSet: true, location: 'Glenwood Manor', price: '1000', members: [], color: '',
  paymentStatus: 'pending',
} as any;

let setEvent: (fn: (e: any) => any) => void = () => {};
const Harness = () => {
  const [event, set] = useState(loaded);
  setEvent = set;
  const api = useOverviewEdit({
    event,
    kind: 'gig',
    onPatched: (p) => set((prev: any) => ({ ...prev, ...p })),
    reloadMembers: () => {},
    reloadTasks: () => {},
  });
  return <OverviewEditSheets card="fee" onClose={() => {}} event={event} kind="gig" api={api} lineup={[]} tasks={[]} />;
};
const extraField = () => screen.getByLabelText('Extra band fee / services') as HTMLInputElement;
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0] as HTMLButtonElement;
const STALE = 'Changed elsewhere. Reload to see the latest.';

beforeEach(() => {
  db.fee = 1000;
  rpc.mockClear();
  updateEvent.mockReset();
  updateEvent.mockResolvedValue({ data: {}, error: null });
});

describe('FeeSheet expected fee (review H1, M2, L4)', () => {
  it('H1: the gig refreshing under the open sheet does not change the fee A saves over', async () => {
    render(<Harness />);
    fireEvent.change(extraField(), { target: { value: '900' } });
    // B saved $1,200 and A's gig refreshed (Realtime, resume, poll) while the sheet is open.
    db.fee = 1200;
    act(() => setEvent((e) => ({ ...e, price: '1200' })));
    expect(extraField().value).toBe('900'); // A's edit is kept
    fireEvent.click(save());
    expect(await screen.findByText(STALE)).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('bw_set_event_fee', { p_event_id: 'g1', p_expected: 1000, p_fee: 900 });
    expect(db.fee).toBe(1200);
  });

  it('M2: the fee was stored but a later step failed: the retry starts from it, no false "Changed elsewhere"', async () => {
    render(<Harness />);
    // To be discussed: fee 0 and payment_status tbd; the second write fails.
    fireEvent.click(screen.getByRole('button', { name: /Fee to be discussed/ }));
    updateEvent.mockResolvedValueOnce({ data: null, error: new Error('boom') });
    fireEvent.click(save());
    await waitFor(() => expect(updateEvent).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(db.fee).toBe(0));
    await waitFor(() => expect(screen.queryByText('Saving…')).toBeNull());
    expect(screen.queryByText(STALE)).toBeNull();
    // Retry: expects the fee A's own write stored.
    fireEvent.click(save());
    await waitFor(() => expect(updateEvent).toHaveBeenCalledTimes(2));
    expect(rpc).toHaveBeenLastCalledWith('bw_set_event_fee', { p_event_id: 'g1', p_expected: 0, p_fee: 0 });
    expect(screen.queryByText(STALE)).toBeNull();
  });

  it('L4: after "Changed elsewhere", what is typed next is not wiped by a later refresh', async () => {
    render(<Harness />);
    fireEvent.change(extraField(), { target: { value: '900' } });
    db.fee = 1200;
    fireEvent.click(save());
    expect(await screen.findByText(STALE)).toBeTruthy();
    await waitFor(() => expect(extraField().value).toBe('1200'));
    // Typing clears the message; the gig refreshing again must keep the typing.
    fireEvent.change(extraField(), { target: { value: '1300' } });
    expect(screen.queryByText(STALE)).toBeNull();
    act(() => setEvent((e) => ({ ...e, price: '1250' })));
    expect(extraField().value).toBe('1300');
  });
});
