/**
 * Owner request Dec 15: a weekly rehearsal with no end date made 24
 * identical cards in the Calendar list. Now it is ONE series card on its
 * next date, and a moved or cancelled date has its own card.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { EventsView } from '../EventsView';
import type { EventData } from '@/app/components/dashboard/EventCard';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysFromNow = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return ymd(d);
};

const series = (over: Partial<EventData> = {}): EventData =>
  ({
    id: 11,
    eventId: 'series-1',
    band_id: 'b1',
    band_name: 'Hudson Line',
    title: 'Weekly run-through',
    status: 'REHEARSAL',
    eventType: 'rehearsal',
    date: daysFromNow(-20),
    time: '20:00',
    endTime: '22:00',
    location: 'Blackbox Studios, New York',
    price: '0',
    members: [],
    color: 'rehearsal',
    is_recurring: true,
    recurrence_rule: { frequency: 'weekly', interval: 1 },
    ...over,
  }) as unknown as EventData;

const renderCalendar = (events: EventData[], onEventClick = vi.fn()) =>
  render(
    <EventsView
      eventFilter="ALL"
      setEventFilter={() => {}}
      eventSearch=""
      setEventSearch={() => {}}
      eventView="calendar"
      groupedEvents={[]}
      allEvents={events}
      rawEvents={events}
      onEventClick={onEventClick}
      isAdmin
      bands={[]}
      bandFilterOptions={[{ id: 'all', name: '' }]}
    />,
  );

describe('Calendar list: a repeating rehearsal is one series card', () => {
  it('a weekly rehearsal with no end shows ONE card, on its next date, with the cadence', () => {
    const onEventClick = vi.fn();
    renderCalendar([series()], onEventClick);
    const cards = screen.getAllByTestId('series-card');
    expect(cards).toHaveLength(1);
    expect(screen.getAllByText('Weekly run-through')).toHaveLength(1);
    expect(cards[0].textContent).toMatch(/EVERY /);
    expect(cards[0].getAttribute('data-date')! >= daysFromNow(0)).toBe(true);
    expect(cards[0].textContent).toMatch(/then /);
    fireEvent.click(cards[0]);
    // Opens the series on its next date (within the coming week).
    const opened = onEventClick.mock.calls[0][0] as EventData;
    expect(opened.eventId).toBe('series-1');
    expect(opened.date >= daysFromNow(0) && opened.date <= daysFromNow(7)).toBe(true);
  });

  it('a moved night is an ordinary card that says it moved; a cancelled date its own card', () => {
    const start = daysFromNow(-21);
    const plus = (n: number) => {
      const d = new Date(`${start}T12:00:00`);
      d.setDate(d.getDate() + n);
      return ymd(d);
    };
    // Week 4 moved to two days later, week 6 cancelled.
    const s = series({ date: start, recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: [plus(28), plus(42)] } });
    const moved = { ...series({ id: 12, eventId: 'one-off', date: plus(30), is_recurring: false, recurrence_rule: undefined }), parentEventId: 'series-1' } as EventData;
    renderCalendar([s, moved]);
    expect(screen.getAllByTestId('series-card')).toHaveLength(1);
    // Which deleted date moved can't be told (final audit 12-18 #20): both
    // show as off, and the move names no "instead of".
    expect(screen.getAllByTestId('series-cancelled').map((el) => el.textContent)).toEqual([
      expect.stringMatching(/DATE CANCELED/),
      expect.stringMatching(/DATE CANCELED/),
    ]);
    expect(screen.queryByTestId('series-moved')).toBeNull();
    const card = screen.getAllByTestId('date-row').find((el) => el.getAttribute('data-date') === plus(30))!;
    expect(card.textContent).toMatch(/Moved from another day/);
  });

  it('a kept original date is said on both days', () => {
    const start = daysFromNow(-21);
    const plus = (n: number) => {
      const d = new Date(`${start}T12:00:00`);
      d.setDate(d.getDate() + n);
      return ymd(d);
    };
    const s = series({ date: start, recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: [plus(28)] } });
    const moved = { ...series({ id: 12, eventId: 'one-off', date: plus(30), is_recurring: false, recurrence_rule: undefined }), parentEventId: 'series-1', movedFrom: plus(28) } as EventData;
    renderCalendar([s, moved]);
    expect(screen.queryByTestId('series-cancelled')).toBeNull();
    expect(screen.getByTestId('series-moved').textContent).toMatch(/MOVED TO .*instead of /);
    expect(screen.getAllByTestId('date-row').find((el) => el.getAttribute('data-date') === plus(30))!.textContent).toMatch(/Moved from [A-Z][a-z]{2}, /);
  });

  it('one move and one deleted date: no guessed "instead of", the date shows as off (re-audit #6)', () => {
    const start = daysFromNow(-21);
    const plus = (n: number) => {
      const d = new Date(`${start}T12:00:00`);
      d.setDate(d.getDate() + n);
      return ymd(d);
    };
    const s = series({ date: start, recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: [plus(28)] } });
    const moved = { ...series({ id: 12, eventId: 'one-off', date: plus(30), is_recurring: false, recurrence_rule: undefined }), parentEventId: 'series-1' } as EventData;
    renderCalendar([s, moved]);
    // A move, or a restore after a move plus a cancel: the rows can't tell.
    expect(screen.getAllByTestId('series-cancelled')).toHaveLength(1);
    expect(screen.queryByTestId('series-moved')).toBeNull();
  });

  it.each([-20, -13])('356: a past night (%i days) changed on its own is there once: not canceled, not moved, the series on its next date', async (back) => {
    // The arrows turn a month that has a width; without one (jsdom) they do nothing, and early in a month that night is in the one before.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(360);
    localStorage.setItem('bw-calendar-month-open', '1');
    const night = daysFromNow(back);
    const s = series({ recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: [night] } });
    const own = { ...series({ id: 12, eventId: 'one-off', title: 'That night', date: night, price: '80', is_recurring: false, recurrence_rule: undefined }), parentEventId: 'series-1', movedFrom: night } as EventData;
    renderCalendar([s, own]);
    expect(screen.queryByTestId('series-cancelled')).toBeNull();
    expect(screen.queryByTestId('series-moved')).toBeNull();
    expect(screen.getAllByTestId('series-card')).toHaveLength(1);
    expect(screen.getAllByText('Weekly run-through')).toHaveLength(1);
    // Its day in the month: one thing on it, that night.
    const day = new Date(`${night}T12:00:00`);
    if (day.getMonth() !== new Date().getMonth()) fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    const name = day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    fireEvent.click(await screen.findByRole('button', { name: `${name}, 1 event` }));
    expect(screen.getAllByText('That night')).toHaveLength(1);
  });
});

describe('Calendar grid: a series keeps every date, repeats drawn outlined', () => {
  it('the next date is solid, the later ones carry the ↻ mark, and the legend explains it', () => {
    localStorage.setItem('bw-calendar-month-open', '1');
    renderCalendar([series()]);
    const marks = document.querySelectorAll('[data-repeat-mark]');
    expect(marks.length).toBeGreaterThan(0);
    // Every repeat cell says so to screen readers.
    const repeatCells = Array.from(document.querySelectorAll('button[aria-label*=", repeat"]'));
    expect(repeatCells.length).toBe(marks.length);
    expect(screen.getByTestId('legend-repeat').textContent).toMatch(/repeat/);
  });

  it('no series, no repeat mark and no legend entry', () => {
    renderCalendar([series({ is_recurring: false, recurrence_rule: undefined, date: daysFromNow(3) })]);
    expect(document.querySelectorAll('[data-repeat-mark]').length).toBe(0);
    expect(screen.queryByTestId('legend-repeat')).toBeNull();
  });
});
