/**
 * On a phone, on the day of a gig with everyone going (and on such a rehearsal) the lineup is a
 * tile only: the sheet it opens must still let the admin edit the lineup.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';
// Every query resolves empty; the event row update and the lineup are mocked.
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
const mocks = vi.hoisted(() => ({
  updateEvent: vi.fn(),
  reloadMembers: vi.fn(),
  cancelledNow: false,
  members: [
    { userId: 'u-1', name: 'Ada Admin', initials: 'AA', role: 'Guitar', fee: 400, status: 'confirmed' },
    { userId: 'u-2', name: 'Bo Bass', initials: 'BB', role: 'Bass', fee: 400, status: 'pending' },
  ],
}));
vi.mock('@/lib/services/events', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/events')>()),
  updateEvent: mocks.updateEvent,
}));
vi.mock('@/lib/services/cancelledMeanwhile', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/cancelledMeanwhile')>()),
  isCancelledNow: async () => mocks.cancelledNow,
}));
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
  useEventMembers: () => ({
    members: mocks.members,
    loading: false,
    error: null,
    paidSupported: false,
    markAllPaid: vi.fn(),
    markingPaid: false,
    markError: null,
    reload: mocks.reloadMembers,
  }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null, reload: vi.fn() }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
// Signed in, as in the app: a save reads this account's queue first.
setOfflineQueueUser('u-1');
import type { EventData } from '../EventCard';

const today = new Date();
const gig: EventData = {
  id: 1, eventId: 'evt-a', band_id: 'band-1', title: 'Wedding Rossi', status: 'CONFIRMED', eventType: 'wedding',
  date: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
  time: '23:59', location: 'Villa Clara', venueName: 'Villa Clara', price: '1000', members: [], color: '#000',
};
const show = () => render(<EventDetail event={gig} isAdmin currentUserId="u-1" onClose={() => {}} />);

beforeEach(() => {
  mocks.members.forEach((m) => (m.status = 'confirmed'));
});
afterEach(cleanup);

describe('the lineup of a gig today, everyone going, on a phone', () => {
  it('the tile’s sheet edits the lineup', async () => {
    show();
    fireEvent.click(await screen.findByTestId('tile-lineup'));
    const sheet = await screen.findByRole('dialog', { name: /Lineup · 2/ });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Edit lineup' }));
    expect(await screen.findByRole('checkbox', { name: 'Ada Admin' })).toBeTruthy();
  });

  it('one with no fee among others with theirs says so; when the fee couldn’t be read, nothing is claimed', async () => {
    const bo = mocks.members[1] as { fee: number; feeNotRead?: boolean };
    bo.fee = 0;
    show();
    fireEvent.click(await screen.findByTestId('tile-lineup'));
    const row = (await screen.findByRole('dialog', { name: /Lineup · 2/ })).querySelector('[aria-label="Bo Bass"]') as HTMLElement;
    expect(row).toHaveTextContent('No fee set');
    cleanup();
    bo.feeNotRead = true;
    show();
    fireEvent.click(await screen.findByTestId('tile-lineup'));
    expect((await screen.findByRole('dialog', { name: /Lineup · 2/ })).querySelector('[aria-label="Bo Bass"]')).not.toHaveTextContent('No fee set');
    delete bo.feeNotRead;
    bo.fee = 400;
  });
});
