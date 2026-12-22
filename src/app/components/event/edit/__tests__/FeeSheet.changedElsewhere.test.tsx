/**
 * 12-20 #118(b): two admins have the gig's fee open. B changes it to $1,200;
 * A, who loaded $1,000, saves. A must not overwrite B's fee: A hears "Changed
 * elsewhere", sees $1,200 after the reload and never sees "Saved".
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// The database: B already saved $1,200.
const db = { fee: 1200, members: {} as Record<string, number> };
const rpc = vi.fn(async (name: string, args: any) => {
  if (name === 'bw_save_event_fees') {
    const { expected_fee, fee, members } = args.p_save;
    if ((expected_fee !== undefined && db.fee !== expected_fee) || members.some((m: any) => db.members[m.user_id] !== m.expected)) return { data: 0, error: null };
    if (fee !== undefined) db.fee = fee;
    members.forEach((m: any) => (db.members[m.user_id] = m.fee));
    return { data: 1, error: null };
  }
  if (name === 'bw_event_private') return { data: [{ event_id: 'g1', private: { fee: db.fee, payment_status: 'pending' } }], error: null };
  return { data: null, error: null };
});
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: any[]) => (rpc as any)(...a) } }));
const updateEvent = vi.fn(async (..._a: unknown[]) => ({ data: {}, error: null }));
vi.mock('@/lib/services/events', () => ({ updateEvent: (...a: unknown[]) => updateEvent(...a) }));
vi.mock('@/lib/offline/syncQueue', () => ({ enqueueMutation: vi.fn(), eventChangeWaiting: async () => false, isOfflineEventId: () => false, waitingFees: async () => null }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: [] }, isAdmin: true }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ data: null, error: null })),
}));

import { OverviewEditSheets } from '../OverviewEditSheets';
import { useOverviewEdit } from '../useOverviewEdit';

// A loaded the gig at $1,000 (no musicians on the lineup: all of it is the extra band fee).
const loaded = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Hudson Valley Wedding', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-06', time: '17:00', timeSet: true, location: 'Glenwood Manor', price: '1000', members: [], color: '',
  paymentStatus: 'pending',
} as any;

const toasts: string[] = [];
const Harness = () => {
  const [event, setEvent] = useState(loaded);
  const api = useOverviewEdit({
    openedAs: null,
    event,
    kind: 'gig',
    onPatched: (p) => setEvent((prev: any) => ({ ...prev, ...p })),
    onToast: (m) => toasts.push(m),
    reloadMembers: () => {},
    reloadTasks: () => {},
  });
  return <OverviewEditSheets card="fee" onClose={() => {}} event={event} kind="gig" api={api} lineup={[]} tasks={[]} />;
};
const extraField = () => screen.getByLabelText('Extra band fee / services') as HTMLInputElement;
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0] as HTMLButtonElement;

describe('Edit fee while another admin changed it', () => {
  beforeEach(() => {
    db.fee = 1200;
    toasts.length = 0;
    rpc.mockClear();
    updateEvent.mockClear();
  });

  it('refuses the old fee, shows the latest, keeps B’s fee, never says Saved', async () => {
    render(<Harness />);
    expect(extraField().value).toBe('1000');
    fireEvent.change(extraField(), { target: { value: '900' } });
    fireEvent.click(save());

    expect(await screen.findByText('Changed elsewhere. Reload to see the latest.')).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('bw_save_event_fees', expect.objectContaining({ p_event_id: 'g1', p_save: { expected_fee: 1000, fee: 900, members: [] } }));
    expect(db.fee).toBe(1200);
    expect(updateEvent).not.toHaveBeenCalled();
    // After the reload the sheet shows $1,200, not A's edit.
    await waitFor(() => expect(extraField().value).toBe('1200'));
    expect(toasts).toEqual([]);
    expect(screen.queryByText('Saved')).toBeNull();

    // Saving again, now from $1,200, goes through.
    fireEvent.change(extraField(), { target: { value: '1300' } });
    fireEvent.click(save());
    await waitFor(() => expect(db.fee).toBe(1300));
    expect(rpc).toHaveBeenLastCalledWith('bw_save_event_fees', expect.objectContaining({ p_save: { expected_fee: 1200, fee: 1300, members: [] } }));
  });
});
