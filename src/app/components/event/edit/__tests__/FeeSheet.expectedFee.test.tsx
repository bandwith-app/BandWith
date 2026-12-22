/**
 * Review of 12-20 #118(b) (H1, L4): the fees a sheet saves over are the ones it loaded, not
 * the live ones; they move only to the fresh fees after a refused save, and that reset runs
 * once. The musicians' fees are checked like the gig's, in both sheets (gap a).
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

const db = { fee: 1000 as number | null, members: {} as Record<string, number> };
const rpc = vi.fn(async (name: string, args: any) => {
  if (name === 'bw_save_event_fees') {
    const { expected_fee, fee, members } = args.p_save;
    if ((expected_fee !== undefined && db.fee !== expected_fee) || members.some((m: any) => db.members[m.user_id] !== m.expected)) return { data: 0, error: null };
    if (fee !== undefined) db.fee = fee;
    members.forEach((m: any) => (db.members[m.user_id] = m.fee));
    return { data: 1, error: null };
  }
  // What wrote the musicians' fees before 282, over anyone's.
  if (name === 'bw_save_event_lineup') {
    args.p_rows.forEach((r: any) => (db.members[r.user_id] = r.fee));
    return { data: args.p_rows.length, error: null };
  }
  if (name === 'bw_event_private') return { data: [{ event_id: 'g1', private: { fee: db.fee, payment_status: 'pending' } }], error: null };
  return { data: null, error: null };
});
const lineupRows = () => {
  const q: any = new Proxy({}, {
    get: (_t, p) => (p === 'then'
      ? (r: any) => Promise.resolve({ data: Object.keys(db.members).map((user_id) => ({ user_id, status: 'confirmed', role: null })), error: null }).then(r)
      : () => q),
  });
  return q;
};
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: any[]) => (rpc as any)(...a), from: () => lineupRows() } }));
const updateEvent = vi.fn(async (..._a: unknown[]): Promise<{ data: unknown; error: unknown }> => ({ data: {}, error: null }));
vi.mock('@/lib/services/events', () => ({ updateEvent: (...a: unknown[]) => updateEvent(...a) }));
vi.mock('@/lib/offline/syncQueue', () => ({ enqueueMutation: vi.fn(), eventChangeWaiting: async () => false, isOfflineEventId: () => false, waitingFees: async () => null }));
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
    openedAs: null,
    event,
    kind: 'gig',
    onPatched: (p) => set((prev: any) => ({ ...prev, ...p })),
    reloadMembers: () => {},
    reloadTasks: () => {},
  });
  const [lineup, setL] = useState<any[]>(startLineup);
  setLineup = setL;
  return <OverviewEditSheets card={card} onClose={() => {}} event={event} kind="gig" api={api} lineup={lineup} tasks={[]} />;
};
let card: 'fee' | 'lineup' = 'fee';
let startLineup: any[] = [];
let setLineup: (l: any[]) => void = () => {};
const person = (userId: string, name: string, fee: number) => ({ userId, name, initials: name[0], role: 'Musician', fee, status: 'confirmed' });
const extraField = () => screen.getByLabelText('Extra band fee / services') as HTMLInputElement;
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0] as HTMLButtonElement;
const STALE = 'Changed elsewhere. Reload to see the latest.';

beforeEach(() => {
  db.fee = 1000;
  db.members = {};
  card = 'fee';
  startLineup = [];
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
    expect(rpc).toHaveBeenCalledWith('bw_save_event_fees', expect.objectContaining({ p_event_id: 'g1', p_save: { expected_fee: 1000, fee: 900, members: [] } }));
    expect(db.fee).toBe(1200);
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

describe('gap a: a musician’s fee someone else changed meanwhile', () => {
  const start = () => {
    db.members = { marta: 300, leo: 200 };
    startLineup = [person('marta', 'Marta Ruiz', 300), person('leo', 'Leo Park', 200)];
  };
  const feeFor = (name: string) => screen.getByLabelText(`Fee for ${name}`) as HTMLInputElement;

  it.each(['fee', 'lineup'] as const)('the %s sheet does not write over it, and shows the latest', async (which) => {
    card = which;
    start();
    render(<Harness />);
    fireEvent.change(feeFor('Leo Park'), { target: { value: '220' } });
    // B gave Leo $260, and the open gig refreshed under A's sheet.
    db.members.leo = 260;
    const fresh = [person('marta', 'Marta Ruiz', 300), person('leo', 'Leo Park', 260)];
    act(() => setLineup(fresh));
    expect(feeFor('Leo Park').value).toBe('220');
    fireEvent.click(save());
    expect(await screen.findByText(STALE)).toBeTruthy();
    expect(db.members).toEqual({ marta: 300, leo: 260 });
    expect(updateEvent).not.toHaveBeenCalled();
    await waitFor(() => expect(feeFor('Leo Park').value).toBe('260'));
    // Typed again, over the latest: saved.
    fireEvent.change(feeFor('Leo Park'), { target: { value: '270' } });
    expect(screen.queryByText(STALE)).toBeNull();
    fireEvent.click(save());
    await waitFor(() => expect(db.members).toEqual({ marta: 300, leo: 270 }));
  });

  it.each([
    ['added', (l: any[]) => [...l, person('sam', 'Sam Ortiz', 180)], 1000],
    ['taken off', (l: any[]) => l.slice(0, 1), 1000],
  ])('review M3: someone %s by B under the open sheet does not move the gig’s fee A saves', async (_what, change, fee) => {
    start();
    render(<Harness />);
    act(() => setLineup(change(startLineup)));
    fireEvent.change(feeFor('Leo Park'), { target: { value: '220' } });
    fireEvent.click(save());
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('bw_save_event_fees', expect.anything()));
    // Leo $20 up on a $1,000 gig with $500 for the band: $1,020, whoever B added or took off.
    const sent = rpc.mock.calls.find(([n]) => n === 'bw_save_event_fees')![1].p_save;
    expect(sent.fee).toBe(fee + 20);
    expect(sent.members.map((m: any) => m.user_id)).toEqual(['marta', 'leo']);
  });

  it('the fee sheet checks the musicians it does not change too: the gig’s fee is their sum', async () => {
    start();
    render(<Harness />);
    fireEvent.change(feeFor('Leo Park'), { target: { value: '220' } });
    db.members.marta = 350;
    fireEvent.click(save());
    expect(await screen.findByText(STALE)).toBeTruthy();
    expect(db).toEqual({ fee: 1000, members: { marta: 350, leo: 200 } });
  });
});
