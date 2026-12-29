import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';

// Dec 20 feedback, block 4 E3:
// #74 "Remove from archive" says what goes with the gig and that nobody is told.
// #75 "Cancel gig" next to Delete: it tells the lineup, keeps the gig's money and
//     notes, and can be undone; a cancelled gig says so and can be put back.
const db = vi.hoisted(() => ({ bandZone: null as string | null }));
vi.mock('@/lib/supabase', () => {
  const builder = (answer: unknown) => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          const p = Promise.resolve({ data: answer, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return {
    supabase: new Proxy({}, { get: (_t, prop) => (...a: unknown[]) => builder(prop === 'from' && a[0] === 'bands' && db.bandZone ? { time_zone: db.bandZone } : null) }),
    isDemoMode: false,
  };
});
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
const lineup = [
  { userId: 'u-1', name: 'Leo M.', initials: 'LM', role: 'Vocals', fee: 300, status: 'confirmed' },
  { userId: 'u-nina', name: 'Nina K.', initials: 'NK', role: 'Keys', fee: 250, status: 'confirmed' },
  { userId: 'u-sam', name: 'Sam O.', initials: 'SO', role: 'Drums', fee: 250, status: 'pending' },
  { userId: 'u-jo', name: 'Jo R.', initials: 'JR', role: 'Bass', fee: 250, status: 'declined' },
];
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({
    members: lineup, loading: false, error: null, paidSupported: true, markAllPaid: vi.fn(), markingPaid: false, markError: null,
  }),
}));
vi.mock('@/lib/memberCalendar', async (orig) => ({
  ...(await orig<typeof import('@/lib/memberCalendar')>()),
  useEventCalendarToken: () => ({ token: null, loading: false, legacy: false }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }),
}));

const subs = vi.hoisted(() => ({ requests: [] as unknown[], list: [] as unknown[] }));
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputyRequests: async () => ({ data: subs.requests, error: null }),
  listDeputies: async () => ({ data: subs.list, error: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const ev = (extra: Partial<EventData> = {}): EventData => ({
  id: 1,
  eventId: '0b5f2c1e-7d3a-4c9b-8e21-5a6f7c8d9e01',
  eventType: 'gig',
  band_id: 'band-1',
  title: 'Rooftop Session',
  status: 'CONFIRMED',
  date: '2099-12-12',
  time: '21:00',
  location: 'Aurora Rooftop, Brooklyn',
  price: '1800',
  members: [],
  color: '#000',
  ...extra,
});

const header = () => document.querySelector('.bw-ed-topbar') as HTMLElement;
const openOptions = async () => {
  await waitFor(() => expect(within(header()).getByRole('button', { name: 'Options' })).toBeTruthy());
  fireEvent.click(within(header()).getByRole('button', { name: 'Options' }));
  return screen.findByRole('dialog', { name: /Options/ });
};
const rows = (sheet: HTMLElement) => within(sheet).getAllByRole('button').map((b) => b.getAttribute('data-action')).filter(Boolean);
const row = (sheet: HTMLElement, key: string) => sheet.querySelector(`[data-action="${key}"]`) as HTMLElement;

afterEach(cleanup);

describe('#74 Remove from archive', () => {
  it('a past gig: the question says lineup, payouts and notes go too and nobody is told; Keep it keeps it', async () => {
    const onDelete = vi.fn();
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev({ title: 'Summer Fest', date: '2025-11-10' })} onDelete={onDelete} />);
    fireEvent.click(within(await openOptions()).getByRole('button', { name: /Remove from archive/ }));
    const ask = await screen.findByRole('dialog', { name: 'Delete Summer Fest?' });
    expect(ask.textContent).toContain('Lineup, payouts and notes go too. Nobody is told.');
    fireEvent.click(within(ask).getAllByRole('button', { name: 'Keep it' }).pop()!);
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(within(await openOptions()).getByRole('button', { name: /Remove from archive/ }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Delete Summer Fest?' })).getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete.mock.calls[0][0]).toBeUndefined();
  });

  it('an upcoming gig: the question says who is told', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} />);
    fireEvent.click(within(await openOptions()).getByRole('button', { name: /Delete this gig/ }));
    const ask = await screen.findByRole('dialog', { name: 'Delete Rooftop Session?' });
    expect(ask.textContent).toContain('Lineup, payouts and notes go too. Told: 2 musicians.');
  });
});

describe('#74 past or not is the band’s clock (first review L2)', () => {
  afterEach(() => {
    db.bandZone = null;
    vi.useRealTimers();
  });
  it('#74 the booked subs told by the app or our email count too', async () => {
    const req = (id: string, deputy_id: string) => ({ id, deputy_id, event_id: ev().eventId, status: 'available', closed_reason: null, deputy_name: id, role: null, fee_offered: null });
    subs.requests = [req('r1', 'd1'), req('r2', 'd2')];
    subs.list = [
      { id: 'd1', name: 'Leo Park', user_id: 'u-leo', email: null, phone: null },
      { id: 'd2', name: 'Nina Alvarez', user_id: null, email: 'nina@example.com', phone: null },
    ];
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} />);
    fireEvent.click(screen.getAllByRole('button', { name: /options/i })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /^Delete/ }));
    expect(await screen.findByText('Lineup, payouts and notes go too. Told: 2 musicians and 2 subs.')).toBeTruthy();
    subs.requests = [];
    subs.list = [];
  });

  it('over on this device but not yet in the band’s zone: the lineup is told', async () => {
    // Dec 13 on a device in UTC or New York; still Dec 12, 10 PM, in Honolulu.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T08:00:00Z'));
    db.bandZone = 'Pacific/Honolulu';
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev({ date: '2026-12-12' })} onDelete={vi.fn()} />);
    fireEvent.click(within(await openOptions()).getByRole('button', { name: /Remove from archive|Delete this gig/ }));
    const ask = await screen.findByRole('dialog', { name: 'Delete Rooftop Session?' });
    await waitFor(() => expect(ask.textContent).toContain('Told: 2 musicians.'));
  });
});

describe('#75 Cancel gig', () => {
  it('admins: Cancel gig before Delete, saying who is told and what is kept; Delete says it removes everything', async () => {
    const onCancelGig = vi.fn();
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} onCancelGig={onCancelGig} />);
    const sheet = await openOptions();
    const keys = rows(sheet);
    expect(keys).toContain('cancel');
    expect(keys.indexOf('cancel')).toBeLessThan(keys.indexOf('delete'));
    // The lineup minus the admin and who said no: Nina and Sam.
    expect(row(sheet, 'cancel').textContent).toContain('Cancel gig');
    expect(row(sheet, 'cancel').textContent).toContain('Tells the lineup. Keeps money and notes');
    expect(row(sheet, 'delete').textContent).toContain('Removes everything');
    fireEvent.click(row(sheet, 'cancel'));
    // B2: asked once, naming the gig, its date and who is told; the way out does nothing.
    const ask = await screen.findByRole('dialog', { name: 'Cancel Rooftop Session?' });
    expect(ask.textContent).toMatch(/Dec 12|December 12/);
    await waitFor(() => expect(ask.textContent).toContain('Told: 2 musicians. Money and notes stay.'));
    fireEvent.click(within(ask).getAllByRole('button', { name: 'Keep the gig' }).pop()!);
    expect(onCancelGig).not.toHaveBeenCalled();
    fireEvent.click(row(await openOptions(), 'cancel'));
    fireEvent.click(await waitFor(() => {
      const b = within(screen.getByRole('dialog', { name: 'Cancel Rooftop Session?' })).getByRole('button', { name: 'Cancel gig' });
      expect((b as HTMLButtonElement).disabled).toBe(false);
      return b;
    }));
    // With the gig's context: its subs are told too (194).
    await waitFor(() => expect(onCancelGig).toHaveBeenCalledWith(expect.objectContaining({ bandId: 'band-1', eventId: ev().eventId, eventTitle: 'Rooftop Session' })));
  });

  it('members, past gigs and quotes have no Cancel gig', async () => {
    const { unmount } = render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-nina" event={ev()} onDecline={vi.fn()} onCancelGig={vi.fn()} />);
    expect(rows(await openOptions())).not.toContain('cancel');
    unmount();
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev({ date: '2025-11-10' })} onDelete={vi.fn()} onCancelGig={vi.fn()} />);
    expect(rows(await openOptions())).not.toContain('cancel');
  });

  it('a cancelled gig says so, keeps its page, and admins put it back from the page or Options', async () => {
    const onRestoreGig = vi.fn();
    // As the calendar maps it: status DRAFT, cancelled.
    render(
      <EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev({ status: 'DRAFT', cancelled: true })} onDelete={vi.fn()} onCancelGig={vi.fn()} onRestoreGig={onRestoreGig} />,
    );
    const card = await screen.findByTestId('ed-gig-cancelled');
    expect(card.textContent).toContain('This gig was canceled');
    expect(screen.getAllByText('CANCELED').length).toBeGreaterThan(0);
    expect(screen.queryByText('DRAFT')).toBeNull();
    const sheet = await openOptions();
    expect(rows(sheet)).toContain('restore');
    expect(rows(sheet)).not.toContain('cancel');
    fireEvent.click(within(sheet).getByRole('button', { name: /Close/ }));
    fireEvent.click(within(card).getByRole('button', { name: 'Put the gig back' }));
    await waitFor(() => expect(onRestoreGig).toHaveBeenCalled());
  });
});

describe('review B1: a cancelled gig made from a quote', () => {
  it('quote_id set, even with a stale QUOTE status: still the cancelled gig, never "Delete this quote"', async () => {
    const onRestoreGig = vi.fn();
    render(
      <EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev({ status: 'QUOTE', cancelled: true, quoteId: 'q-1' })} onDelete={vi.fn()} onRestoreGig={onRestoreGig} />,
    );
    const card = await screen.findByTestId('ed-gig-cancelled');
    expect(card.textContent).toContain('This gig was canceled');
    const sheet = await openOptions();
    expect(rows(sheet)).toContain('restore');
    expect(sheet.textContent).not.toContain('Delete this quote');
  });
});

describe('re-review 2 L1: a cancelled gig is not played or covered', () => {
  const openLineup = async () => {
    fireEvent.click((await screen.findAllByRole('button', { name: /DETAILS|Open lineup details/i }))[0]);
    await screen.findByRole('dialog');
  };
  it('the gig as confirmed offers Live and a sub for who said no', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Live' }));
    expect(await screen.findByRole('dialog', { name: /^Live: / })).toBeTruthy();
    cleanup();
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} />);
    await openLineup();
    expect(screen.getByRole('button', { name: 'Find a sub' })).toBeTruthy();
  });
  it('cancelled: neither', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev({ status: 'DRAFT', cancelled: true })} />);
    await screen.findByTestId('ed-gig-cancelled');
    expect(screen.queryAllByRole('button', { name: /Open Live/ })).toHaveLength(0);
    await openLineup();
    expect(screen.queryByRole('button', { name: 'Find a sub' })).toBeNull();
  });
});

describe('B8: Cancel and Delete count the same people', () => {
  it('the booked subs are named apart, in both', async () => {
    subs.requests = [{ id: 'r1', deputy_id: 'd1', event_id: ev().eventId, status: 'available', closed_reason: null, deputy_name: 'Leo', role: null, fee_offered: null }];
    subs.list = [{ id: 'd1', name: 'Leo Park', user_id: 'u-leo', email: null, phone: null }];
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} onCancelGig={vi.fn()} />);
    fireEvent.click(row(await openOptions(), 'cancel'));
    const cancel = await screen.findByRole('dialog', { name: 'Cancel Rooftop Session?' });
    await waitFor(() => expect(cancel.textContent).toContain('Told: 2 musicians and 1 sub.'));
    fireEvent.click(within(cancel).getAllByRole('button', { name: 'Keep the gig' }).pop()!);
    fireEvent.click(row(await openOptions(), 'delete'));
    const del = await screen.findByRole('dialog', { name: 'Delete Rooftop Session?' });
    await waitFor(() => expect(del.textContent).toContain('Told: 2 musicians and 1 sub.'));
    subs.requests = [];
    subs.list = [];
  });
});

// Tenth walk I1: a "no" to one night changes nothing in who the server tells (bw_event_recipient_ids reads
// the lineup row, not event_night_answers), whichever date is open and whichever is canceled.
describe('I1: who is told of a canceled date is not counted from the night that is open', () => {
  const rehearsal = () => ev({ eventType: 'rehearsal', status: 'REHEARSAL', title: 'Tuesday Rehearsal', date: '2099-12-30', is_recurring: true, recurrence_rule: { frequency: 'weekly' } } as Partial<EventData>);
  it('somebody who can’t make the open date is still counted, for that date and for the series', async () => {
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={rehearsal()} onDelete={vi.fn()} onCancelSeriesDate={vi.fn()} lineupNights={[{ userId: 'u-nina', cantNights: ['2099-12-30'] }]} />);
    fireEvent.click(within(await openOptions()).getByRole('button', { name: /Delete this rehearsal/ }));
    const which = await screen.findByRole('dialog', { name: 'This date or all of them?' });
    await waitFor(() => expect(which.textContent).toContain('Told: 2 musicians.'));
    fireEvent.click(within(which).getByRole('button', { name: /Delete the whole series/ }));
    const series = await screen.findByRole('dialog', { name: 'Delete the whole series?' });
    await waitFor(() => expect(series.textContent).toContain('Told: 2 musicians.'));
  });
});

describe('review L1: one person', () => {
  it('Cancel gig says "1 musician", not "1 musicians"', async () => {
    const one = [lineup[0], lineup[1]];
    lineup.splice(0, lineup.length, ...one);
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} onCancelGig={vi.fn()} />);
    const sheet = await openOptions();
    fireEvent.click(row(sheet, 'cancel'));
    const ask = await screen.findByRole('dialog', { name: 'Cancel Rooftop Session?' });
    await waitFor(() => expect(ask.textContent).toContain('Told: 1 musician. Money'));
  });
});
