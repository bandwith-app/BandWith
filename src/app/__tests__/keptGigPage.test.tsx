// @vitest-environment jsdom
/**
 * Offline study, Dec 24: the gig page with no signal, though it had just been open. The lineup, the rehearsals, the
 * to-dos, the expenses and a sub's own gigs said they could not be loaded.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { db, keptStore } from '@/lib/offline/__tests__/keptStore';

vi.mock('@/lib/offline/storage', async () => (await import('@/lib/offline/__tests__/keptStore')).storageMock());
vi.mock('@/lib/supabase', async () => (await import('@/lib/offline/__tests__/keptStore')).supabaseMock());
vi.mock('@/lib/services/payouts', async (o) => ({
  ...(await o<object>()),
  payMember: async (_e: string, id: string) => ({ data: { user_id: id, paid_at: '2026-12-24T17:00:00Z', paid_method: 'zelle', paid_on: '2026-12-24', paid_note: null }, error: null }),
  getEventMemberPayouts: vi.fn(async () => (db.online ? { data: [], error: null, detailsSupported: true, receiptsSupported: true } : { data: [], error: new Error('TypeError: Failed to fetch') })),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));

import { useEventMembers } from '@/app/components/event/useEventMembers';
import { useGigRehearsals } from '@/lib/services/rehearsalSubs';
import { useEventTasks } from '@/lib/services/eventTasks';
import { useGigExpenses } from '@/app/hooks/useGigExpenses';
import { DeputyGigsScreen, useMyDeputyGigs } from '@/app/components/deputy/DeputyGigsScreen';
import { DeputiesSection } from '@/app/components/band/DeputiesSection';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const signal = (on: boolean) => { db.online = on; };
const back = () => act(async () => { signal(true); window.dispatchEvent(new Event('online')); });

beforeEach(() => {
  keptStore.clear();
  setDeviceAccount('me');
  signal(true);
  db.tables = {};
  db.rpc = {};
});
afterEach(() => { cleanup(); __resetDeviceAccount(); });

/** Opened once with a signal, then again without. */
async function reopened<T>(hook: () => T) {
  const first = renderHook(hook);
  await waitFor(() => expect(keptStore.size).toBeGreaterThan(0), { timeout: 8000 });
  await settle();
  first.unmount();
  signal(false);
  const again = renderHook(hook);
  await settle();
  return again;
}

describe('the gig page opened again with no signal', () => {
  it('who plays: names and answers, with when they are from; and a new read when the signal is back', async () => {
    db.tables.event_members = [{ user_id: 'u-1', status: 'confirmed', role: 'Guitar' }, { user_id: 'u-2', status: 'pending', role: 'Bass' }];
    const band = { id: 'b1', members: [{ user_id: 'u-1', profile: { full_name: 'Maya Brooks' }, role: 'admin' }, { user_id: 'u-2', profile: { full_name: 'Sam Ortiz' }, role: 'member' }] };
    const opts = { eventId: 'e1', bandId: 'b1', currentUserId: 'u-1', bands: [band], selectedBand: band };
    const { result } = await reopened(() => useEventMembers(opts));
    expect(result.current.members?.map((m) => m.name)).toEqual(['Maya Brooks', 'Sam Ortiz']);
    expect(result.current.savedAt).toBeGreaterThan(0);
    db.tables.event_members = [{ user_id: 'u-1', status: 'confirmed', role: 'Guitar' }];
    await back();
    await waitFor(() => expect(result.current.members).toHaveLength(1));
    expect(result.current.savedAt ?? null).toBeNull();
  });

  it('somebody marked paid is still paid (final review of 1.2.0)', async () => {
    db.tables.event_members = [{ user_id: 'u-2', status: 'confirmed', role: 'Bass' }];
    const band = { id: 'b1', members: [{ user_id: 'u-2', profile: { full_name: 'Sam Ortiz' }, role: 'member' }] };
    const opts = { eventId: 'e1', bandId: 'b1', currentUserId: 'me', bands: [band], selectedBand: band };
    const first = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(first.result.current.members).toHaveLength(1));
    await settle();
    await act(async () => void expect(await first.result.current.setPaid('u-2', true, { method: 'zelle', paidOn: '2026-12-24', note: null })).toBe(true));
    await settle();
    first.unmount();
    signal(false);
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.[0].paidAt).toBe('2026-12-24T17:00:00Z'));
  });

  it('the rehearsals for it', async () => {
    db.tables.events = [{ id: 'r1', title: 'Rehearsal', event_date: '2027-01-08', start_time: '19:00', status: 'confirmed' }];
    const { result } = await reopened(() => useGigRehearsals('e1'));
    expect(result.current.error).toBe(false);
    expect(result.current.rehearsals).toHaveLength(1);
    expect(result.current.savedAt).toBeGreaterThan(0);
  });

  it('the to-dos: on screen, but not taken as just read (nothing is written from them)', { timeout: 15000 }, async () => {
    db.tables.rehearsal_tasks = [{ id: 't1', event_id: 'e1', title: 'Rent the van', completed: false, created_at: '2026-12-01T12:00:00Z' }];
    const { result } = await reopened(() => useEventTasks('e1'));
    await waitFor(() => expect(result.current.tasks).toHaveLength(1));
    expect(result.current.tasks.map((x) => x.title)).toEqual(['Rent the van']);
    expect(result.current.savedAt).toBeGreaterThan(0);
    expect(result.current.loaded).toBe(false);
  });

  it('the expenses', async () => {
    db.tables.event_expenses = [{ id: 'x1', event_id: 'e1', amount: 80, category: 'fuel', note: 'Gas to Hoboken', created_at: '2026-12-01T12:00:00Z' }];
    const { result } = await reopened(() => useGigExpenses('e1', true));
    expect(result.current.savedAt).toBeGreaterThan(0);
    expect(result.current.unread).toBe(false);
  });

  it('expenses never read here: unknown, not zero', async () => {
    signal(false);
    const { result } = renderHook(() => useGigExpenses('e1', true));
    await settle();
    expect(result.current.unread).toBe(true);
  });
});

describe('subs with no signal', () => {
  const sub = { id: 's1', band_id: 'b1', name: 'Andre Wells', instrument: 'Bass', phone: '(201) 555-0142', email: null, notes: null, default_fee: null, user_id: null, created_at: '' };

  it('the list opens with its phones, and says when it is from', async () => {
    db.tables.band_deputies = [sub];
    const first = render(<DeputiesSection bandId="b1" />);
    expect(await screen.findByText('Andre Wells')).toBeTruthy();
    await settle();
    first.unmount();
    signal(false);
    render(<DeputiesSection bandId="b1" />);
    expect(await screen.findByText('Andre Wells')).toBeTruthy();
    expect(screen.getByText(/^Saved copy from/)).toBeTruthy();
  });

  it('never read here: could not be loaded, never "No subs yet"', async () => {
    signal(false);
    render(<DeputiesSection bandId="b1" />);
    expect(await screen.findByText('Could not load the subs.')).toBeTruthy();
    expect(screen.queryByText(/No subs? yet/)).toBeNull();
  });

  it('somebody who only plays as a sub reads their gigs', async () => {
    db.rpc.bw_my_deputy_gigs = { bands: ['Hudson Line'], gigs: [{ id: 'r1', token: 't', band_name: 'Hudson Line', event_title: 'Pier Night', event_date: '2099-01-10', status: 'accepted', changes: [], closed: false }] };
    const first = render(<DeputyGigsScreen onClose={() => {}} />);
    expect((await screen.findAllByText(/Pier Night/)).length).toBeGreaterThan(0);
    await settle();
    first.unmount();
    signal(false);
    render(<DeputyGigsScreen onClose={() => {}} />);
    expect((await screen.findAllByText(/Pier Night/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/^Saved copy from/)).toBeTruthy();
  });

  it('an answer given in Sub gigs is known on Home at once', async () => {
    const gig = { id: 'r1', token: 't', band_name: 'Hudson Line', event_title: 'Pier Night', event_date: '2099-01-10', status: 'pending', changes: [], closed: false };
    db.rpc.bw_my_deputy_gigs = { bands: ['Hudson Line'], gigs: [gig] };
    const home = renderHook(() => useMyDeputyGigs(true, true));
    const page = renderHook(() => useMyDeputyGigs());
    await waitFor(() => expect([home, page].map((h) => h.result.current.data?.gigs[0].status)).toEqual(['pending', 'pending']));
    act(() => page.result.current.update({ ...gig, status: 'available' } as never));
    expect(home.result.current.data?.gigs[0].status).toBe('available');
  });

  it('an answer just given stays, now and when opened again with no signal', async () => {
    const gig = { id: 'r1', token: 't', band_name: 'Hudson Line', event_title: 'Pier Night', event_date: '2099-01-10', status: 'pending', changes: [], closed: false };
    db.rpc.bw_my_deputy_gigs = { bands: [], gigs: [gig] };
    const { result, unmount } = renderHook(() => useMyDeputyGigs());
    await waitFor(() => expect(result.current.data?.gigs[0].status).toBe('pending'));
    await settle();
    act(() => result.current.update({ ...gig, status: 'accepted' } as never));
    signal(false);
    let read = true;
    await act(async () => { read = await result.current.reload(); });
    expect(read).toBe(false);
    expect(result.current.data?.gigs[0].status).toBe('accepted');
    unmount();
    const again = renderHook(() => useMyDeputyGigs());
    await waitFor(() => expect(again.result.current.data?.gigs[0].status).toBe('accepted'));
    expect(again.result.current.savedAt).toBeGreaterThan(0);
  });
});
