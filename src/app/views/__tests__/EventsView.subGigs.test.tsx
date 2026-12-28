// Home says "Next up · Calendar" for a gig played as a sub: the Calendar has it too, in the month and in the
// list, under its band and with the sub's own fee; a request still to answer stands as a date to answer.
import React from 'react';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { EventsView } from '../EventsView';
import type { EventData } from '@/app/components/dashboard/EventCard';
import { findBandConflict } from '@/app/components/event/PersonalGigParts';
import { alsoOn } from '@/app/components/event/AlsoThatDay';
import { toDatePickerEvents } from '@/app/components/ui/DatePicker';
import { subCalendar, subClashes } from '@/lib/subHome';
import type { DeputyGig } from '@/lib/services/deputies';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
afterEach(cleanup);

const soon = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// A Wednesday in the middle of a month: the day is in the week and the month shown.
vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 9, 10) });
afterAll(() => { vi.useRealTimers(); });
const DAY = soon(2);
const sub = (over: Partial<DeputyGig>): DeputyGig => ({
  id: 'q1', token: 't', status: 'available', deputy_name: 'Leo M.', role: 'Vocals', fee: 150, currency: 'USD', reply_note: null, responded_at: null,
  band_name: 'The Late Shift', event_title: 'Jazz Brunch', event_type: 'gig', event_date: DAY, start_time: '12:00:00', end_time: '15:00:00',
  load_in_time: null, soundcheck_time: null, venue_name: 'Harbor House Hotel', venue_city: 'Jersey City', venue_address: null,
  event_cancelled: false, changes: [], before: {}, closed: false, ...over,
});

const calendar = (gigs: DeputyGig[], admin = true) => {
  const onEventClick = vi.fn();
  const events = subCalendar(gigs);
  render(
    <EventsView
      eventFilter="ALL" setEventFilter={() => {}} eventSearch="" setEventSearch={() => {}} eventView="calendar" groupedEvents={[]}
      allEvents={events} rawEvents={events} onEventClick={onEventClick} isAdmin={admin} isAdminOfBand={(id) => admin && id === 'b1'}
      bands={admin ? [{ id: 'b1', name: 'Hudson Line' }] : []} bandFilterOptions={[]}
    />,
  );
  return onEventClick;
};
const row = () => screen.getByTestId('date-row');
const dayCell = () => screen.getAllByRole('button').find((b) => /^\w+, \w+ \d+, 1 event/.test(b.getAttribute('aria-label') ?? ''))!;

describe('the Calendar of who plays as a sub', () => {
  it.each([['with a band of their own', true], ['with no band', false]])('%s: the gig is in the list with its band and their fee, and nothing to run', (_w, admin) => {
    const onEventClick = calendar([sub({})], admin);
    for (const said of [/Jazz Brunch/, /The Late Shift/, /\$150/, /Harbor House Hotel/, /You're in/]) expect(row().textContent).toMatch(said);
    expect(within(row()).queryByText(/Missing info|No fee set/)).toBeNull();
    fireEvent.click(row());
    expect(onEventClick.mock.calls[0][0].subOf.requestId).toBe('q1');
  });

  it('the month has it on its day, and the day opened says whose it is', () => {
    const onEventClick = calendar([sub({})]);
    expect(dayCell().getAttribute('aria-label')).toMatch(/The Late Shift/);
    expect(dayCell().style.outline).not.toMatch(/dashed/);
    fireEvent.click(dayCell());
    const day = screen.getByTestId('day-picker');
    expect(day.textContent).toMatch(/The Late Shift.*Jazz Brunch/);
    fireEvent.click(within(day).getByText('Jazz Brunch'));
    expect(onEventClick.mock.calls[0][0].subOf.requestId).toBe('q1');
  });

  it('not answered yet: a date to answer, dashed in the month as a possible gig, its answer in Sub gigs', () => {
    const onEventClick = calendar([sub({ status: 'pending' })]);
    expect(row().textContent).not.toMatch(/You're in/);
    expect(row().style.backgroundColor).toBe('var(--muted)');
    expect(dayCell().style.outline).toMatch(/dashed/);
    fireEvent.click(within(row()).getByRole('button', { name: 'Answer: Jazz Brunch' }));
    expect(onEventClick).toHaveBeenCalledTimes(1);
  });

  it('a yes with a change to confirm is still their date, and asks', () => {
    calendar([sub({ changes: ['start'] })]);
    expect(row().style.backgroundColor).toBe('var(--accent-gig)');
    expect(within(row()).getByRole('button', { name: 'Answer: Jazz Brunch' })).toBeInTheDocument();
  });

  it('a no, a withdrawn, a covered or a canceled one is not on any day', () => {
    expect(subCalendar([sub({ status: 'unavailable' }), sub({ status: 'cancelled', covered: true }), sub({ closed: true }), sub({ event_cancelled: true })])).toEqual([]);
  });
});

describe('another date on that day', () => {
  const mine = { id: 1, eventId: 'p1', date: DAY, title: 'Pier Social', status: 'CONFIRMED' } as unknown as EventData;
  it('is told of the gig they said yes to, never of one not answered', () => {
    const yes = subClashes([sub({}), sub({ id: 'q2', status: 'pending', event_title: 'Not yet' })]);
    expect(yes).toHaveLength(1);
    expect(alsoOn(yes, { eventId: 'x', date: DAY }, 'Event')).toBe('Jazz Brunch · The Late Shift · 12 PM');
    expect(toDatePickerEvents(yes)).toEqual([{ date: DAY, kind: 'gig' }]);
    expect(findBandConflict(mine, yes)?.subOf?.requestId).toBe('q1');
  });

  it('it books nobody of a band: only the person sees it', () => {
    const [e] = subClashes([sub({})]);
    expect([e.members, e.memberUserIds, e.bookedUserIds]).toEqual([[], undefined, undefined]);
  });
});

// Last walk Y3: the link said a number the Past events page didn't list (a past sub gig was counted there too).
describe('"N past events" on the Calendar', () => {
  it('counts what the Past events page lists, not the past dates played as a sub', () => {
    const own: EventData = { id: 'e1', eventId: 'e1', title: 'Rooftop Set', date: soon(-3), eventType: 'gig', status: 'CONFIRMED', band_id: 'b1' } as unknown as EventData;
    const events = [own, ...subCalendar([sub({ event_date: soon(-2) })])];
    render(
      <EventsView
        eventFilter="ALL" setEventFilter={() => {}} eventSearch="" setEventSearch={() => {}} eventView="list" groupedEvents={[]}
        allEvents={events} rawEvents={events} pastEvents={[own]} onEventClick={() => {}} onOpenPastEvents={() => {}}
        isAdmin bands={[{ id: 'b1', name: 'Hudson Line' }]} bandFilterOptions={[]}
      />,
    );
    expect(screen.getAllByText('1 past event').length).toBeGreaterThan(0);
    expect(screen.queryByText('2 past events')).toBeNull();
  });
});
