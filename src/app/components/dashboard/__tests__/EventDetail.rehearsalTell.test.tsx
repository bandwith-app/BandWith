import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, within, waitFor } from '@testing-library/react';

// Review of #743, H3: the subs asked to a rehearsal hear of a change and of a
// delete as a gig's do. Made-up band (New York area).

vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          const p = Promise.resolve({ data: null, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => () => builder() }) };
});
const mocks = vi.hoisted(() => ({ updateEvent: vi.fn(), requests: vi.fn(), list: vi.fn(), latest: vi.fn(), gig: vi.fn(), booked: vi.fn(), invite: vi.fn() }));
vi.mock('@/lib/services/rehearsalSubs', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalSubs')>()),
  readRehearsalGig: mocks.gig,
  listGigSubsForRehearsal: mocks.booked,
  inviteRehearsalSubs: mocks.invite,
}));
vi.mock('@/lib/services/events', async (orig) => ({ ...(await orig<typeof import('@/lib/services/events')>()), updateEvent: mocks.updateEvent }));
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputyRequests: mocks.requests,
  listDeputies: mocks.list,
  latestSubEmails: mocks.latest,
  oldOffEmails: async () => new Map(),
}));
// No offline queue here: nothing of this rehearsal waits to be sent.
vi.mock('@/lib/offline/syncQueue', async (orig) => ({ ...(await orig<typeof import('@/lib/offline/syncQueue')>()), eventChangeWaiting: async () => false }));
const opened = vi.hoisted(() => vi.fn());
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), openExternal: opened }));
// The fields are compared in eventRowSave.test.ts: here, only what the card sends.
vi.mock('@/lib/services/eventRowSave', () => ({
  rowClashes: async () => [],
  saveEventRow: async (id: string, edit: { updates: Record<string, unknown> }) => {
    const { error } = await mocks.updateEvent(id, edit.updates);
    return error ? { kind: 'error', error } : { kind: 'saved', row: edit.updates };
  },
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => null, useBand: () => ({ selectedBand: null, bands: [] }) }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null, reload: vi.fn() }),
}));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null, reload: vi.fn() }) }));

// The wheel picker: a plain input here.
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: (p: { id?: string; value?: string; onChange: (v: string) => void }) => (
    <input id={p.id} value={p.value ?? ''} onChange={(e) => p.onChange(e.target.value)} />
  ),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const rehearsal: EventData = {
  id: 1,
  eventId: 'evt-r',
  band_id: 'band-1',
  band_name: 'The Hudson Line',
  title: 'Band rehearsal',
  status: 'REHEARSAL',
  eventType: 'rehearsal',
  date: '2099-12-19',
  time: '19:00',
  location: 'Studio 5',
  venueName: 'Studio 5',
  price: '0',
  members: [],
  color: '#000',
};

const request = (id: string, deputy: string) => ({ id, deputy_id: deputy, event_id: 'evt-r', status: 'available', token: null, fee_offered: null, role: null });
const deputy = (id: string, name: string, email: string | null) => ({ id, name, email, phone: '+12015550100', user_id: null });

beforeEach(() => {
  mocks.requests.mockReset().mockResolvedValue({ data: [request('r1', 'd1'), request('r2', 'd2')], error: null });
  mocks.list.mockReset().mockResolvedValue({ data: [deputy('d1', 'Sam Okafor', null), deputy('d2', 'Nina Alvarez', 'nina@example.com')], error: null });
  mocks.latest.mockReset().mockResolvedValue(new Map([['r2', { emailed: true, at: new Date().toISOString() }]]));
  mocks.updateEvent.mockReset().mockResolvedValue({ data: {}, error: null });
  mocks.gig.mockReset().mockResolvedValue({ data: null, error: null });
  mocks.booked.mockReset();
  mocks.invite.mockReset();
});
afterEach(cleanup);

const openOption = async (name: string) => {
  fireEvent.click((await screen.findAllByRole('button', { name: 'Options' }))[0]);
  const sheet = await screen.findByRole('dialog', { name: /Options/ });
  fireEvent.click(within(sheet).getByRole('button', { name }));
};
/**
 * The question that read the subs gives way to the one with their messages. It slides out under it,
 * busy (nothing on it can be tapped), and a loaded machine can still be drawing it: wait until it has left.
 */
const confirmAfterTelling = async () => {
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Confirm delete' })).toHaveLength(1), { timeout: 5000 });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
};
const show = (event: EventData, onDelete = vi.fn()) => {
  render(<EventDetail event={event} onClose={vi.fn()} onEventUpdated={vi.fn()} onToast={vi.fn()} currentUserId="u-1" isAdmin onDelete={onDelete} />);
  return onDelete;
};

describe('Rehearsal subs hear of a delete and a change (#743 H3)', () => {
  it('a rehearsal deleted: the message for the sub our email cannot reach, then it is deleted', async () => {
    const onDelete = show(rehearsal);
    await openOption('Delete this rehearsal');
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm delete' }));
    expect(await screen.findByText('Sam Okafor has no account. Tell them the rehearsal is off.')).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();
    await confirmAfterTelling();
    expect(onDelete).toHaveBeenCalled();
  });

  it('the whole series deleted: the same, and then the series', async () => {
    const onDelete = show({ ...rehearsal, is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } } as EventData);
    await openOption('Delete this rehearsal');
    fireEvent.click(screen.getByRole('button', { name: 'Delete the whole series' }));
    expect(await screen.findByText('Sam Okafor has no account. Tell them the rehearsals are off.')).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();
    await confirmAfterTelling();
    expect(onDelete).toHaveBeenCalledWith('series', expect.anything(), expect.anything());
  });

  it('a new time: only the sub the change email did not go to', async () => {
    show(rehearsal);
    await openOption('Edit title, date & times');
    await screen.findByText('Title, date & times');
    const dialog = screen.getAllByRole('dialog').find((d) => within(d).queryByText('Title, date & times'))!;
    fireEvent.change(dialog.querySelector('#ovw-start')!, { target: { value: '20:00' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /^Save$/ }));
    });
    expect(await screen.findByText('We didn’t email Sam Okafor. Send them the change.')).toBeTruthy();
    // Nina gets our email: said, not listed.
    expect(screen.getByText('We’re emailing Nina Alvarez about the change.')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Subs to tell' })).queryByText(/Nina Alvarez/)).toBeNull();
    expect(mocks.latest).toHaveBeenCalledWith(['r2'], ['changed']);
  });
});

describe('Deleting a rehearsal or its series (#743 round 2)', () => {
  const weekly = { ...rehearsal, is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } } as EventData;
  const series = () => fireEvent.click(screen.getByRole('button', { name: 'Delete the whole series' }));

  it('R2-1: an unreadable list says rehearsal and never blocks', async () => {
    const onDelete = show(rehearsal);
    await screen.findAllByRole('button', { name: 'Options' });
    mocks.requests.mockResolvedValue({ data: null, error: { message: 'boom' } });
    await openOption('Delete this rehearsal');
    expect(await screen.findByText('Couldn’t read the subs on this rehearsal: tell them yourself.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete anyway' }));
    expect(onDelete).toHaveBeenCalled();
  });

  it('R2-2: the series: the rehearsals are off, not one date', async () => {
    show(weekly);
    await openOption('Delete this rehearsal');
    series();
    expect(await screen.findByText('Sam Okafor has no account. Tell them the rehearsals are off.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Text message' }));
    await act(async () => {});
    const sent = decodeURIComponent(String(opened.mock.calls[opened.mock.calls.length - 1]?.[0]));
    expect(sent).toContain('every date from now on');
    expect(sent).not.toContain('Dec 19');
  });

  it('busy while reading (R2-8); leaving the page before the yes deletes nothing (walk B7)', async () => {
    const onDelete = vi.fn();
    const page = render(<EventDetail event={weekly} onClose={vi.fn()} onEventUpdated={vi.fn()} onToast={vi.fn()} currentUserId="u-1" isAdmin onDelete={onDelete} />);
    await openOption('Delete this rehearsal');
    let release: (v: unknown) => void = () => {};
    mocks.requests.mockReturnValueOnce(new Promise((r) => { release = r; }));
    series();
    expect(((await screen.findByRole('button', { name: 'Confirm delete' })) as HTMLButtonElement).disabled).toBe(true);
    page.unmount();
    await act(async () => release({ data: [request('r1', 'd1')], error: null }));
    expect(onDelete).not.toHaveBeenCalled();
  });
});

describe('On a rehearsal for a gig (#743 M3)', () => {
  it('an admin asks the booked sub who is not asked yet', async () => {
    mocks.gig.mockResolvedValue({ data: 'gig-1', error: null });
    mocks.requests.mockResolvedValue({ data: [request('r1', 'd1')], error: null });
    mocks.booked.mockResolvedValue({ data: [{ deputy_id: 'd1', name: 'Sam Okafor' }, { deputy_id: 'd2', name: 'Nina Alvarez' }], error: null });
    mocks.invite.mockResolvedValue({ data: [{ deputy_id: 'd2', name: 'Nina Alvarez', channel: 'app' }], error: null });
    show(rehearsal);
    fireEvent.click(await screen.findByRole('button', { name: 'Ask Nina Alvarez' }));
    expect(mocks.invite).toHaveBeenCalledWith('evt-r', ['d2']);
    expect(screen.queryByRole('button', { name: 'Ask Sam Okafor' })).toBeNull();
  });
});
