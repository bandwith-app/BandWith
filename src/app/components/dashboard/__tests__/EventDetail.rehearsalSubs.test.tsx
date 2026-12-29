import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { within, render, cleanup, screen, waitFor, fireEvent } from '@testing-library/react';

/**
 * Block 5, H1 (Dec 20 feedback):
 * 190: the gig page lists the rehearsals for this gig (date, the sub asked)
 *      and has "Add a rehearsal", which starts one already filled in.
 * 234: the old "Edit rehearsal" page is gone: nothing on a rehearsal's page
 *      opens it (it lost gear ticks and songs could not move by touch).
 * Made-up band (New York).
 */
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
  members: [
    { userId: 'u-1', name: 'Ada Admin', initials: 'AA', role: 'Guitar', fee: 0, status: 'confirmed' },
    { userId: 'u-2', name: 'Bo Bass', initials: 'BB', role: 'Bass', fee: 0, status: 'pending' },
  ],
  rehearsals: vi.fn(() => ({
    rehearsals: [{ id: 'evt-r1', title: 'Rehearsal', date: '2027-01-12', time: '19:00', subs: ['Nina Alvarez'] }],
    loading: false,
    error: false,
    reload: vi.fn(),
  })),
}));
vi.mock('@/lib/services/rehearsalSubs', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalSubs')>()),
  useGigRehearsals: mocks.rehearsals,
}));
// A saved setlist row whose song is gone: the in-page editor can't take it.
vi.mock('@/lib/livePackStore', async (orig) => ({
  ...(await orig<typeof import('@/lib/livePackStore')>()),
  readPack: vi.fn(async () => null),
  readPackBySetlist: vi.fn(async () => null),
  fetchSetlistRows: vi.fn(async () => ({ rows: [{ id: 'row-1', song_id: null, set_number: 1, song: { title: 'Old tune' } }], error: null })),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => null, useBand: () => ({ selectedBand: null, bands: [] }) }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({
    members: mocks.members, loading: false, error: null, paidSupported: false,
    markAllPaid: vi.fn(), markingPaid: false, markError: null, reload: vi.fn(),
  }),
}));
vi.mock('@/lib/services/eventTasks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/eventTasks')>()),
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null, reload: vi.fn() }),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

declare const process: { env: Record<string, string | undefined> };
import { setBandZones } from '@/lib/gigTiming';
import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

vi.setConfig({ testTimeout: 30_000 });

const gig: EventData = {
  id: 1, eventId: 'evt-g', band_id: 'band-1', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-01-23', time: '21:00', endTime: '23:30', location: 'Westlight, Brooklyn', venueName: 'Westlight',
  price: '0', members: [], color: '#000',
};
const rehearsal: EventData = {
  id: 2, eventId: 'evt-r', band_id: 'band-1', title: 'Band rehearsal', status: 'REHEARSAL', eventType: 'rehearsal',
  date: '2099-01-12', time: '19:00', endTime: '21:00', location: 'Blackbox Studios, Queens', venueName: 'Blackbox Studios',
  price: '0', members: [], color: '#000', setlistId: 'sl-1',
} as EventData;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  // A test's own answer for the list must not stay for the next one.
  mocks.rehearsals.mockReset();
});

describe('190: rehearsals for this gig', () => {
  it('lists them with the sub asked, and Add a rehearsal starts one from the gig', async () => {
    const onAddRehearsal = vi.fn();
    render(<EventDetail event={gig} onClose={vi.fn()} onEdit={vi.fn()} onChat={vi.fn()} isAdmin currentUserId="u-1" onAddRehearsal={onAddRehearsal} />);
    expect((await screen.findAllByText('Rehearsals for this gig')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Nina invited/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a rehearsal' })[0]);
    expect(onAddRehearsal).toHaveBeenCalledTimes(1);
  });

  it('a member sees them too, without the subs asked or Add a rehearsal', async () => {
    render(<EventDetail event={gig} onClose={vi.fn()} onEdit={vi.fn()} onChat={vi.fn()} isAdmin={false} currentUserId="u-2" onAddRehearsal={vi.fn()} />);
    // Who plays it: the rehearsal with the rest that concerns them.
    expect((await screen.findAllByTestId('gig-rehearsal')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Nina invited/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add a rehearsal' })).toBeNull();
  });

  it('355: a rehearsal that repeats is on the next night I can make', async () => {
    const open = vi.fn();
    mocks.rehearsals.mockReturnValue({ rehearsals: [{ id: 'evt-w', title: 'Weekly', date: '2099-01-06', time: '19:00', subs: [] }], loading: false, error: false, reload: vi.fn() });
    const weekly = { ...rehearsal, eventId: 'evt-w', date: '2099-01-06', is_recurring: true, recurrence_rule: { frequency: 'weekly' }, onNight: { '2099-01-06': { goingCount: 1, bookedUserIds: [], myAnswer: 'out' as const } } } as EventData;
    render(<EventDetail event={gig} onClose={vi.fn()} onEdit={vi.fn()} onChat={vi.fn()} isAdmin={false} currentUserId="u-2" allEvents={[gig, weekly]} onOpenRehearsal={open} />);
    const tile = await screen.findByTestId('gig-rehearsal');
    expect(tile.textContent).toContain('Jan 13');
    fireEvent.click(tile);
    expect(open).toHaveBeenCalledWith('evt-w', '2099-01-13');
  });

  // Review of walk 11, 7: from Madrid, past midnight, tonight's rehearsal in New York hasn't begun.
  it('a rehearsal of tonight, on the band’s clock, is still there; once over, it isn’t', async () => {
    const zone = process.env.TZ;
    process.env.TZ = 'Europe/Madrid';
    setBandZones([{ id: 'band-1', time_zone: 'America/New_York' }]);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      mocks.rehearsals.mockReturnValue({ rehearsals: [{ id: 'evt-r1', title: 'Rehearsal', date: '2099-01-12', time: '19:00', end: '22:00', subs: [] }], loading: false, error: false, reload: vi.fn() } as never);
      const page = () => render(<EventDetail event={gig} onClose={vi.fn()} onEdit={vi.fn()} onChat={vi.fn()} isAdmin={false} currentUserId="u-2" />);
      vi.setSystemTime(new Date(2099, 0, 13, 0, 30));
      page();
      expect((await screen.findAllByTestId('gig-rehearsal')).length).toBeGreaterThan(0);
      cleanup();
      vi.setSystemTime(new Date(2099, 0, 13, 6, 30));
      page();
      await screen.findAllByText('Rooftop Session');
      expect(screen.queryByTestId('gig-rehearsal')).toBeNull();
    } finally {
      vi.useRealTimers();
      setBandZones([]);
      process.env.TZ = zone;
    }
  });

  it('a member of a gig with none reads nothing about them', async () => {
    mocks.rehearsals.mockReturnValue({ rehearsals: [], loading: false, error: false, reload: vi.fn() });
    render(<EventDetail event={gig} onClose={vi.fn()} onEdit={vi.fn()} onChat={vi.fn()} isAdmin={false} currentUserId="u-2" />);
    await screen.findAllByText('Rooftop Session');
    expect(screen.queryByText('Rehearsals for this gig')).toBeNull();
  });
});

describe('234: no way to the old Edit rehearsal page', () => {
  it('third walk Q6: a row opens that rehearsal', async () => {
    const onOpenEvent = vi.fn();
    render(<EventDetail event={gig} onClose={vi.fn()} onEdit={vi.fn()} onChat={vi.fn()} onOpenEvent={onOpenEvent} isAdmin currentUserId="u-1" />);
    const rows = await screen.findAllByRole('button', { name: /invited/ });
    fireEvent.click(rows[0]);
    expect(onOpenEvent).toHaveBeenCalledWith(expect.any(String));
  });

  it('third walk Q3: canceling and deleting the gig name the rehearsal that stays', async () => {
    const stays = /The rehearsal on Tue, Jan 12 stays on\. Cancel it from its page if you don’t need it\./;
    render(<EventDetail event={gig} onClose={vi.fn()} onEdit={vi.fn()} onChat={vi.fn()} onCancelGig={vi.fn()} onDelete={vi.fn()} isAdmin currentUserId="u-1" />);
    const options = async (name: RegExp) => {
      fireEvent.click((await screen.findAllByRole('button', { name: 'Options' }))[0]);
      fireEvent.click(within(await screen.findByRole('dialog', { name: /Options/ })).getByRole('button', { name }));
    };
    await options(/Cancel gig/);
    expect((await screen.findByRole('dialog', { name: 'Cancel Rooftop Session?' })).textContent).toMatch(stays);
    fireEvent.click(screen.getAllByRole('button', { name: 'Keep the gig' })[0]);
    await options(/Delete/);
    expect((await screen.findByRole('dialog', { name: 'Delete Rooftop Session?' })).textContent).toMatch(stays);
  });

  it('every EDIT on a rehearsal stays on its page', async () => {
    const onEdit = vi.fn();
    render(<EventDetail event={rehearsal} onClose={vi.fn()} onEdit={onEdit} onChat={vi.fn()} isAdmin currentUserId="u-1" />);
    await waitFor(() => expect(screen.getAllByText('Bo Bass').length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.queryAllByText('Loading…')).toHaveLength(0));
    for (const b of screen.queryAllByRole('button', { name: /^EDIT|^Edit$|Assign setlist/ })) fireEvent.click(b);
    expect(onEdit).not.toHaveBeenCalled();
  });
});

// Fourth walk, small: German read "Geteilt durch 1 Zusagen".
describe('a studio cost with one person going', () => {
  it('is counted in the singular', async () => {
    render(<EventDetail event={{ ...rehearsal, price: '90' }} onClose={vi.fn()} onEdit={vi.fn()} onChat={vi.fn()} isAdmin currentUserId="u-1" />);
    expect((await screen.findAllByText('Split between 1 person going')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Split between 1 going')).toBeNull();
  });
});
