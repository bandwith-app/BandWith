/**
 * App 2.0 · Calendar: it opens on the whole month, or on its week where the
 * screen is too short for it; the next dates come with the viewer's own answer.
 */
import React from 'react';
import { describe, it, expect, afterEach, beforeEach, onTestFinished, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { EventsView } from '../EventsView';
import { myAnswerOf } from '@/app/components/calendar/DateRow';
import { handleBackFromStack } from '@/lib/backStack';
import type { EventData } from '@/app/components/dashboard/EventCard';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const askSpot = vi.hoisted(() => vi.fn());
vi.mock('@/lib/spotlight', async (real) => ({ ...(await real<object>()), askSpot }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

// Monday, November 16, 2026.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 16, 10) });
});
afterEach(() => {
  cleanup();
  while (handleBackFromStack());
  localStorage.clear();
  vi.useRealTimers();
  askSpot.mockReset();
});

let seq = 0;
const ev = (over: Partial<EventData>): EventData =>
  ({ id: ++seq, eventId: `e${seq}`, band_id: 'b1', title: `Event ${seq}`, status: 'CONFIRMED', time: '20:00', location: 'Rooftop Bar, New York', price: '0', members: ['LM', 'MC'], goingCount: 1, color: 'gig', ...over }) as unknown as EventData;

const show = (events: EventData[], over: Partial<React.ComponentProps<typeof EventsView>> = {}) =>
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
      {...over}
    />,
  );
/** The days of the strip or month on screen (the ones beside it are disabled). */
const days = () => screen.getAllByRole('button').filter((b) => /^\w+day, \w+ \d+/.test(b.getAttribute('aria-label') ?? '') && !(b as HTMLButtonElement).disabled);
/** A phone on its side: too short for the whole month. */
const onItsSide = () => {
  const real = window.matchMedia;
  window.matchMedia = ((q: string) => ({ matches: /max-height: 520px/.test(q), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  onTestFinished(() => {
    window.matchMedia = real;
  });
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('Calendar 2.0: a day opens whole', () => {
  it('a filter never makes a day look free', () => {
    const gig = ev({ title: 'Rooftop Session', date: '2026-11-18' });
    const rehearsal = ev({ title: 'Set run-through', date: '2026-11-19', eventType: 'rehearsal', type: 'rehearsal' } as Partial<EventData>);
    show([gig], { eventFilter: 'GIGS', rawEvents: [gig, rehearsal] });
    fireEvent.click(screen.getByRole('button', { name: /^Thursday, November 19/ }));
    expect(screen.queryByText(/Nothing scheduled/)).toBeNull();
    expect(screen.getAllByText(/Set run-through/i).length).toBeGreaterThan(0);
  });
});

describe('Calendar 2.0: the month', () => {
  it('opens on the whole month, with nothing to open or close', () => {
    localStorage.setItem('bw-calendar-month-open', '0');
    show([]);
    expect(days()).toHaveLength(30);
    expect(screen.getByRole('heading', { name: 'NOVEMBER 2026' })).toBeTruthy();
    expect(screen.queryByTestId('toggle-month')).toBeNull();
  });

  it('the legend names a possible gig only when the month has one', () => {
    show([ev({ date: '2026-11-30', holdOf: { id: 'h1', bandId: 'b1', date: '2026-11-30', title: 'Winter gala', answers: [] } as never })]);
    expect(screen.getByTestId('legend-hold').textContent).toBe('Possible gig');
    cleanup();
    show([ev({ date: '2026-11-30' })]);
    expect(screen.queryByTestId('legend-hold')).toBeNull();
  });
});

describe('Calendar 2.0: the week, on a phone on its side', () => {
  beforeEach(onItsSide);

  it('opens on this week, Monday first, with its name', () => {
    show([]);
    expect(days()).toHaveLength(7);
    expect(days()[0].getAttribute('aria-label')).toMatch(/^Monday, November 16.*today/);
    expect(screen.getByRole('heading', { name: 'NOVEMBER 2026' })).toBeTruthy();
    // Each arrow says the week it goes to: "Next week" alone is also a poll's button, over the calendar.
    expect(screen.getByRole('button', { name: /^Previous week, [A-Z][a-z]{2} \d+ – [A-Z][a-z]{2} \d+$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Next week, [A-Z][a-z]{2} \d+ – [A-Z][a-z]{2} \d+$/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Next week' })).toBeNull();
  });

  it('one tap opens the whole month, one closes it, and the device keeps the choice', () => {
    show([]);
    expect(screen.getByRole('button', { name: 'Full month' }).getAttribute('aria-expanded')).toBe('false');
    press('Full month');
    expect(days()).toHaveLength(30);
    cleanup();
    show([]);
    expect(days()).toHaveLength(30);
    press('One week');
    expect(days()).toHaveLength(7);
    cleanup();
    show([]);
    expect(days()).toHaveLength(7);
  });

  it('closing the month keeps the picked day in view', () => {
    show([]);
    press('Full month');
    fireEvent.click(days().find((d) => /November 4/.test(d.getAttribute('aria-label')!))!);
    press('One week');
    expect(days()[0].getAttribute('aria-label')).toMatch(/November 2/);
  });

  it('a possible gig is heard on its day, alone or with a gig', () => {
    const hold = (date: string) => ev({ date, holdOf: { id: `h${date}`, bandId: 'b1', date, title: 'Winter gala', answers: [] } as never });
    show([hold('2026-11-18'), hold('2026-11-19'), ev({ date: '2026-11-19' })]);
    expect(days()[2].getAttribute('aria-label')).toMatch(/Possible gig/);
    expect(days()[3].getAttribute('aria-label')).toMatch(/2 events, Possible gig/);
  });
});

describe('Calendar 2.0: the next dates', () => {
  it('each one says my own answer', () => {
    show([ev({ title: 'Yes', date: '2026-11-17', myAnswer: 'in' }), ev({ title: 'No', date: '2026-11-18', myAnswer: 'out' }), ev({ title: 'Not on it', date: '2026-11-19' })]);
    expect(screen.getAllByTestId('my-answer').map((a) => a.textContent)).toEqual(["You're in", "You can't make it"]);
  });

  it('one still to answer opens where the answer is given', () => {
    const open = vi.fn();
    const gig = ev({ title: 'Winter gala', date: '2026-11-17', myAnswer: 'ask' });
    show([gig], { onEventClick: open });
    press('Answer: Winter gala');
    expect(open).toHaveBeenCalledTimes(1);
    expect(askSpot).toHaveBeenCalledWith({ kind: 'answer' }, { scope: gig.eventId });
  });

  it('a cancelled gig asks nothing and claims no answer', () => {
    show([ev({ title: 'Off', date: '2026-11-17', status: 'DRAFT', cancelled: true, myAnswer: 'ask' } as Partial<EventData>)]);
    expect(screen.queryByTestId('answer-date')).toBeNull();
    expect(screen.queryByTestId('date-going')).toBeNull();
  });

  it('a new month is named once, above its first date', () => {
    show([ev({ date: '2026-11-17' }), ev({ date: '2026-12-03' }), ev({ date: '2026-12-10' })]);
    expect(screen.getAllByRole('heading', { level: 3 }).filter((h) => h.textContent === 'December')).toHaveLength(1);
  });

  it('the type filter is a menu that says what is shown, and Back closes it', () => {
    const pick = vi.fn();
    show([], { setEventFilter: pick });
    press('Filter by type: All types');
    expect(handleBackFromStack()).toBe(true);
  });

  it('picks a type', () => {
    const pick = vi.fn();
    show([], { setEventFilter: pick });
    fireEvent.click(within(screen.getByRole('group', { name: 'Filter by type' })).getByRole('button'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Gigs/ }));
    expect(pick).toHaveBeenCalledWith('GIGS');
  });
});

describe('myAnswerOf', () => {
  it('reads the viewer\'s row, whatever its case', () => {
    const members = [{ userId: 'a', status: 'Confirmed' }, { userId: 'b', status: 'declined' }, { userId: 'c', status: 'pending' }];
    expect(['a', 'b', 'c', 'z', undefined].map((id) => myAnswerOf(members, id))).toEqual(['in', 'out', 'ask', undefined, undefined]);
  });
});

describe('Calendar 2.0: the month beside the dates', () => {
  it('a day is named with its date and the events it shows', () => {
    const host = document.body.appendChild(document.createElement('div'));
    Object.defineProperty(host, 'clientWidth', { value: 900 });
    show([ev({ title: 'Rooftop Session', date: '2026-11-18' })], { monthPane: { host } });
    expect(within(host).getByRole('button', { name: /^Wednesday, November 18.*Rooftop Session$/ })).toBeTruthy();
    host.remove();
  });

  it('a canceled gig on a day with another one says so by its own name', () => {
    const host = document.body.appendChild(document.createElement('div'));
    Object.defineProperty(host, 'clientWidth', { value: 900 });
    show([ev({ title: 'Hudson Valley Wedding', date: '2026-11-21', status: 'CANCELLED', cancelled: true }), ev({ title: 'Tech Summit', date: '2026-11-21' })], { monthPane: { host } });
    const name = within(host).getByRole('button', { name: /^Saturday, November 21/ }).textContent;
    expect(name).toMatch(/Hudson Valley Wedding, CANCELED/);
    expect(name).not.toMatch(/Tech Summit, CANCELED/);
    host.remove();
  });
});

describe('Calendar 2.0: a folded Duo on its side', () => {
  it('Full month and Who’s free share the month’s line, so the next date is in view', () => {
    onItsSide();
    show([ev({ date: '2026-11-18' })]);
    const line = screen.getByRole('heading', { name: /November 2026/i }).parentElement!.parentElement!;
    expect(within(line).getByTestId('toggle-month')).toBeTruthy();
    expect(screen.getAllByTestId('toggle-month')).toHaveLength(1);
  });
});
