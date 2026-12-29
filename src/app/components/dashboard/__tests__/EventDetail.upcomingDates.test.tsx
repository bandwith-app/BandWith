import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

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
  members: [
    { userId: 'u-1', name: 'Ada Admin', initials: 'AA', role: 'Guitar', fee: 400, status: 'confirmed' },
    { userId: 'u-2', name: 'Bo Bass', initials: 'BB', role: 'Bass', fee: 400, status: 'pending' },
  ],
}));
vi.mock('@/lib/services/events', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/events')>()),
  updateEvent: mocks.updateEvent,
}));
vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co');
const cal = vi.hoisted(() => ({ openExternal: vi.fn() }));
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), openExternal: cal.openExternal }));
vi.mock('@/lib/memberCalendar', async (orig) => ({
  ...(await orig<typeof import('@/lib/memberCalendar')>()),
  useCalendarToken: () => ({ token: 'c'.repeat(64), loading: false }),
  // #285 (182): Add to calendar asks for a one-event link and whether the old link needs a look.
  // Stand-ins as in EventDetail.calendar.test.tsx (the real hooks read the session).
  useEventCalendarToken: () => ({ token: 'd'.repeat(64), loading: false, legacy: false }),
  useCalendarLinkReview: () => false,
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

// The venue field: a pick from the suggestions is one button here.

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

/**
 * Owner request Dec 15: the Calendar shows a series once, so the rehearsal's
 * page lists its dates: the next 8, then Show more. Each date opens on its
 * own; admins move or cancel one date alone, or edit the whole series.
 */
const series: EventData = {
  id: 1,
  eventId: '11111111-2222-4333-8444-555555555555',
  band_id: 'band-1',
  band_name: 'Velvet Static',
  title: 'Weekly rehearsal',
  status: 'REHEARSAL',
  eventType: 'rehearsal',
  date: '2099-01-06',
  time: '19:00',
  endTime: '22:00',
  location: 'Blackbox Studios',
  price: '0',
  members: [],
  color: '#000',
  is_recurring: true,
  recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2099-01-20'] },
} as EventData;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const show = (props: Partial<React.ComponentProps<typeof EventDetail>> = {}) => {
  const onOpenSeriesDate = vi.fn();
  const onCancelSeriesDate = vi.fn();
  render(
    <EventDetail
      event={series}
      onClose={vi.fn()}
      onEventUpdated={vi.fn()}
      onToast={vi.fn()}
      currentUserId="u-1"
      isAdmin
      onOpenSeriesDate={onOpenSeriesDate}
      onCancelSeriesDate={onCancelSeriesDate}
      {...props}
    />,
  );
  return { onOpenSeriesDate, onCancelSeriesDate };
};

const rows = () => within(screen.getByTestId('series-upcoming-dates')).getAllByRole('listitem');

describe('Event detail: a repeating rehearsal lists its upcoming dates', () => {
  it('the next 8 (the cancelled one left out), then Show more', () => {
    show();
    expect(rows()).toHaveLength(8);
    const first = rows().map((r) => r.textContent || '');
    expect(first[0]).toMatch(/Jan 6/);
    expect(first.join(' ')).not.toMatch(/Jan 20/);
    expect(first[0]).toMatch(/OPEN NOW/);
    fireEvent.click(screen.getByRole('button', { name: 'SHOW MORE' }));
    expect(rows()).toHaveLength(16);
  });

  it('357: a night moved to another day is among them, on its new day, and opens itself', () => {
    const onOpenEvent = vi.fn();
    const night = { ...series, id: 7, eventId: '99999999-2222-4333-8444-555555555555', date: '2099-01-22', time: '20:00', is_recurring: false, recurrence_rule: undefined, parentEventId: series.eventId, movedFrom: '2099-01-20' } as EventData;
    show({ allEvents: [night, { ...night, id: 8, eventId: '99999999-2222-4333-8444-666666666666', date: '2099-01-27' } as EventData], onOpenEvent });
    const all = rows().map((r) => r.textContent || '');
    expect(all.slice(2, 5)).toEqual([expect.stringMatching(/Jan 22.*8 PM.*Moved from Tue, Jan 20/), expect.stringMatching(/Jan 27/), expect.stringMatching(/Jan 27/)]);
    expect(all.filter((x) => /Moved from/.test(x))).toHaveLength(2); // the series' own Jan 27 is on too
    fireEvent.click(screen.getByRole('button', { name: /^Open .*Jan 22/ }));
    expect(onOpenEvent).toHaveBeenCalledWith(night.eventId);
  });

  it('a date opens on its own', () => {
    const { onOpenSeriesDate } = show();
    fireEvent.click(screen.getByRole('button', { name: /^Open .*Jan 13/ }));
    expect(onOpenSeriesDate).toHaveBeenCalledWith('2099-01-13');
  });

  it('an admin cancels one date alone', async () => {
    const { onCancelSeriesDate } = show();
    fireEvent.click(screen.getByRole('button', { name: /^Options for .*Jan 27/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel this date' }));
    // B2: asked first, with the date and who is told.
    const ask = await screen.findByRole('dialog', { name: /^Cancel .*\?$/ });
    expect(ask.textContent).toMatch(/January 27|Jan 27/);
    expect(ask.textContent).toMatch(/Told: |Nobody is told/);
    expect(onCancelSeriesDate).not.toHaveBeenCalled();
    fireEvent.click(await waitFor(() => {
      const b = within(ask).getByRole('button', { name: 'Cancel date' }) as HTMLButtonElement;
      expect(b.disabled).toBe(false);
      return b;
    }));
    expect(onCancelSeriesDate).toHaveBeenCalledWith('2099-01-27');
  });

  it('an admin moves one date: that date opens, then its date & times', async () => {
    const { onOpenSeriesDate } = show();
    fireEvent.click(screen.getByRole('button', { name: /^Options for .*Jan 13/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Move this date' }));
    expect(onOpenSeriesDate).toHaveBeenCalledWith('2099-01-13');
  });

  it('Edit the whole series opens the series edit', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /EDIT THE WHOLE SERIES/ }));
    expect(await screen.findByLabelText('Rehearsal date')).toBeTruthy();
  });

  // B1: the sheet said "Only this date" and rewrote every week.
  it('Move this date, on the date open now: that date alone, with no repeat to change', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /^Options for .*Jan 6/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Move this date' }));
    expect(await screen.findByText(/the other dates stay as they are/)).toBeTruthy();
    expect(screen.queryByRole('radiogroup', { name: 'Repeats' })).toBeNull();
  });

  it('Move this date, on a later one: the same once that date is open', async () => {
    const props = { onClose: vi.fn(), onToast: vi.fn(), currentUserId: 'u-1', isAdmin: true, onOpenSeriesDate: vi.fn(), onCancelSeriesDate: vi.fn() };
    const { rerender } = render(<EventDetail event={series} {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /^Options for .*Jan 13/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Move this date' }));
    rerender(<EventDetail event={{ ...series, date: '2099-01-13', seriesDate: '2099-01-06' } as EventData} {...props} />);
    expect(await screen.findByText(/the other dates stay as they are/)).toBeTruthy();
    expect(screen.queryByRole('radiogroup', { name: 'Repeats' })).toBeNull();
  });

  it('a member sees the dates, without the admin choices', () => {
    show({ isAdmin: false });
    expect(rows()).toHaveLength(8);
    expect(screen.queryByRole('button', { name: /^Options for / })).toBeNull();
    expect(screen.queryByRole('button', { name: /EDIT THE WHOLE SERIES/ })).toBeNull();
  });

  it('a one-time rehearsal has no list', () => {
    show({ event: { ...series, is_recurring: false, recurrence_rule: undefined } as EventData });
    expect(screen.queryByTestId('series-upcoming-dates')).toBeNull();
  });
});
