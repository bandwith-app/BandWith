/**
 * Partner's request, 12-06: a mark of its own for each band on the calendar,
 * for people who play in several bands. A ringed dot in the band's color
 * (lib/bandColor), always next to the band's name where a name fits.
 */
import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { EventsView } from '../EventsView';
import { handleBackFromStack } from '@/lib/backStack';
import { bandColorHex } from '@/lib/bandColor';
import type { EventData } from '@/app/components/dashboard/EventCard';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const now = new Date();
const inMonth = (day: number) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const dayName = (day: number) =>
  new Date(now.getFullYear(), now.getMonth(), day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

const HUDSON = { id: 'b1', name: 'Hudson Line', color: { key: 'violet', hex: bandColorHex('violet') } } as const;
const BRASS = { id: 'b2', name: 'Brooklyn Brass', color: { key: 'tangerine', hex: bandColorHex('tangerine') } } as const;

let seq = 0;
const ev = (over: Partial<EventData>): EventData =>
  ({
    id: ++seq,
    eventId: `e${seq}`,
    title: `Event ${seq}`,
    status: 'CONFIRMED',
    time: '20:00',
    location: 'Rockwood Music Hall, New York',
    price: '0',
    members: [],
    color: 'gig',
    ...over,
  }) as unknown as EventData;

const hudsonGig = ev({ band_id: 'b1', band_name: 'Hudson Line', title: 'Rooftop Session', date: inMonth(10) });
const brassGig = ev({ band_id: 'b2', band_name: 'Brooklyn Brass', title: 'Brass Night', date: inMonth(11) });
const sameDayA = ev({ band_id: 'b1', band_name: 'Hudson Line', title: 'Matinee', date: inMonth(12), time: '14:00' });
const sameDayB = ev({ band_id: 'b2', band_name: 'Brooklyn Brass', title: 'Late Set', date: inMonth(12), time: '22:00' });
const personal = ev({ band_name: 'Personal', title: 'Wedding sub', date: inMonth(13) });
const events = [hudsonGig, brassGig, sameDayA, sameDayB, personal];

beforeEach(() => {
  // The month is open, as this person left it (App 2.0: it opens on the week).
  localStorage.setItem('bw-calendar-month-open', '1');
});

const renderCalendar = (over: Partial<React.ComponentProps<typeof EventsView>> = {}) =>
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
      onEventClick={() => {}}
      isAdmin
      bands={[HUDSON, BRASS]}
      bandFilterOptions={[
        { id: 'all', name: '' },
        { id: 'b1', name: 'Hudson Line' },
        { id: 'b2', name: 'Brooklyn Brass' },
        { id: 'personal', name: '' },
      ]}
      {...over}
    />,
  );

/** The day's cell in the month on screen (the months beside it are disabled). */
const cell = (day: number) =>
  screen
    .getAllByRole('button')
    .find((b) => !(b as HTMLButtonElement).disabled && (b.getAttribute('aria-label') ?? '').startsWith(dayName(day)))!;
const dots = (el: Element) => Array.from(el.querySelectorAll('[data-band-dot]')).map((d) => d.getAttribute('data-band-dot'));

afterEach(() => {
  cleanup();
  while (handleBackFromStack());
});

describe('Calendar, several bands: each band’s mark', () => {
  it('month: a day shows the dot of the band playing', () => {
    renderCalendar();
    expect(dots(cell(10))).toEqual(['violet']);
    expect(dots(cell(11))).toEqual(['tangerine']);
  });

  it('month: a day with two bands shows both dots, a personal gig none', () => {
    renderCalendar();
    expect(dots(cell(12)).sort()).toEqual(['tangerine', 'violet']);
    expect(dots(cell(13))).toEqual([]);
  });

  it('month: the day is read with its bands, not by color alone', () => {
    renderCalendar();
    expect(cell(10).getAttribute('aria-label')).toMatch(/Hudson Line/);
    expect(cell(12).getAttribute('aria-label')).toMatch(/Hudson Line.*Brooklyn Brass|Brooklyn Brass.*Hudson Line/);
  });

  it('the dot is the band color, ringed with the text color of where it sits', () => {
    renderCalendar();
    const dot = cell(10).querySelector<HTMLElement>('[data-band-dot]')!;
    expect(dot.style.backgroundColor).toBeTruthy();
    expect(dot.className).toMatch(/border-current/);
    expect(dot.getAttribute('aria-hidden')).toBe('true');
  });

  it('a day with several events: each row names its band with its dot', () => {
    renderCalendar();
    fireEvent.click(cell(12));
    const picker = within(screen.getByTestId('day-picker'));
    const matinee = picker.getByRole('button', { name: /Matinee/ });
    expect(dots(matinee)).toEqual(['violet']);
    expect(within(matinee).getByText('Hudson Line')).toBeTruthy();
    expect(dots(picker.getByRole('button', { name: /Late Set/ }))).toEqual(['tangerine']);
  });

  it('opening an event of the day leaves the day open: Back lands on it', async () => {
    const onEventClick = vi.fn();
    renderCalendar({ onEventClick });
    fireEvent.click(cell(12));
    fireEvent.click(within(screen.getByTestId('day-picker')).getByRole('button', { name: /Matinee/ }));
    expect(onEventClick).toHaveBeenCalledTimes(1);
    // Past the time a closing panel takes to go.
    await new Promise((done) => setTimeout(done, 600));
    expect(within(screen.getByTestId('day-picker')).getByRole('button', { name: /Late Set/ })).toBeTruthy();
  });

  it('a day with several events: a long title goes on on the next line, never cut', () => {
    renderCalendar();
    fireEvent.click(cell(12));
    const title = within(within(screen.getByTestId('day-picker')).getByRole('button', { name: /Matinee/ })).getByText(/Matinee/);
    // "HUDSON VALLEY WEDDI…" on the closed Duo: one line was not enough.
    expect(title.className).not.toMatch(/(^| )(truncate|line-clamp)/);
    expect(title.className).toContain('[overflow-wrap:break-word]');
  });

  it('the band filter doubles as the legend: a dot on each band, none on All and Personal', () => {
    renderCalendar();
    fireEvent.click(within(screen.getByRole('group', { name: 'Filter by band' })).getByRole('button'));
    expect(dots(screen.getByRole('menuitemradio', { name: /Hudson Line/ }))).toEqual(['violet']);
    expect(dots(screen.getByRole('menuitemradio', { name: /Brooklyn Brass/ }))).toEqual(['tangerine']);
    expect(dots(screen.getByRole('menuitemradio', { name: /All bands/ }))).toEqual([]);
    expect(dots(screen.getByRole('menuitemradio', { name: /Personal/ }))).toEqual([]);
  });

  it('list: the band chip on each card carries the dot', () => {
    const later = [
      ev({ band_id: 'b1', band_name: 'Hudson Line', title: 'Far Gig', date: '2099-06-15' }),
      ev({ band_id: 'b2', band_name: 'Brooklyn Brass', title: 'Far Brass', date: '2099-06-16' }),
    ];
    renderCalendar({ eventView: 'list', allEvents: later, rawEvents: later });
    const chip = screen.getAllByText('Hudson Line').find((el) => el.closest('[data-band-chip]'))!.closest('[data-band-chip]')!;
    expect(dots(chip)).toEqual(['violet']);
    const other = screen.getAllByText('Brooklyn Brass').find((el) => el.closest('[data-band-chip]'))!.closest('[data-band-chip]')!;
    expect(dots(other)).toEqual(['tangerine']);
  });
});

describe('Calendar, one band picked: everything on it is that band’s', () => {
  it('no dot and no band name on the dates; the filter says whose they are', () => {
    renderCalendar({ selectedBandPill: 'b1' });
    expect(dots(cell(10))).toEqual([]);
    expect(document.querySelectorAll('[data-band-chip]').length).toBe(0);
  });
});

describe('Calendar, one band: nothing to tell apart', () => {
  it('no band dots anywhere', () => {
    const { container } = renderCalendar({ bands: [{ id: 'b1', name: 'Hudson Line' }], bandFilterOptions: [] });
    expect(container.querySelectorAll('[data-band-dot]').length).toBe(0);
    expect(cell(10).getAttribute('aria-label')).not.toMatch(/Hudson Line/);
  });
});
