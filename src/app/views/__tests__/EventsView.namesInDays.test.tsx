/** The month beside the week on a tablet or a computer: wide enough, its days say the event's name (App 2.0). */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { EventsView } from '../EventsView';
import { installTextScale } from '@/lib/textScale';
import { bandColorHex } from '@/lib/bandColor';
import type { EventData } from '@/app/components/dashboard/EventCard';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const now = new Date();
const on = (day: number) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const ev = (id: string, title: string, day: number) =>
  ({ id, eventId: id, title, status: 'CONFIRMED', time: '20:00', location: '', price: '0', members: [], color: 'gig', band_id: 'b1', band_name: 'Hudson Line', date: on(day) }) as unknown as EventData;
const events = [ev('a', 'Metropolitan Philharmonic Evening', 10), ev('b', 'Matinee', 12), ev('c', 'Late Set', 12)];
const bands = [
  { id: 'b1', name: 'Hudson Line', color: { key: 'violet', hex: bandColorHex('violet') } },
  { id: 'b2', name: 'Brooklyn Brass', color: { key: 'teal', hex: bandColorHex('teal') } },
] as const;

let host: HTMLElement;
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  Object.defineProperty(host, 'clientWidth', { value: 600 });
  render(
    <EventsView eventFilter="ALL" setEventFilter={vi.fn()} eventSearch="" setEventSearch={vi.fn()} eventView="calendar" groupedEvents={[]} allEvents={events} rawEvents={events} onEventClick={vi.fn()} isAdmin
      bands={[...bands]} bandFilterOptions={[{ id: 'all', name: '' }, { id: 'b1', name: 'Hudson Line' }, { id: 'b2', name: 'Brooklyn Brass' }]} monthPane={{ host }} />,
  );
});
afterEach(() => {
  cleanup();
  host.remove();
});
const day = (title: string) => [...host.querySelectorAll('[data-month-day]')].find((d) => d.textContent!.includes(title))!;

describe('a name inside its day', () => {
  it('goes on two lines between its words; a word wider than the day ends in "…", never on the next line', () => {
    // The band's dot is an inline block too, with no words in it.
    const words = [...day('Philharmonic').querySelectorAll('.inline-block')].filter((w) => w.textContent);
    expect(words.map((w) => w.textContent)).toEqual(['Metropolitan', 'Philharmonic', 'Evening']);
    for (const w of words) expect(w.className).toContain('truncate');
    expect(words[0].parentElement!.className).toContain('line-clamp-2');
    expect(host.innerHTML).not.toContain('overflow-wrap:anywhere');
  });
  it('its band is beside the number, the whole width is the name’s; with two events each has its own', () => {
    const dot = (el: Element) => el.querySelector('[data-band-dot]');
    const one = day('Philharmonic');
    expect(dot(one)!.closest('.justify-between')!.textContent).toBe('10');
    expect(dot(day('Matinee'))!.closest('.justify-between')).toBeNull();
  });
  it('at twice the text a day has no room for a name: the dots, as on a phone', () => {
    expect(host.querySelector('[data-month-day]')).not.toBeNull();
    const drawn = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40);
    let stop = () => {};
    act(() => {
      stop = installTextScale();
    });
    expect(host.querySelector('[data-month-day]')).toBeNull();
    act(() => stop());
    drawn.mockRestore();
  });
  // Tenth walk H2: beside a gig, the one date of a weekly rehearsal I can't make was only a gray ring.
  it('says which of the day’s events I can’t make', () => {
    cleanup();
    const jam = { ...ev('r', 'Weekly rehearsal', 12), status: 'REHEARSAL', eventType: 'rehearsal', myAnswer: 'in', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 }, onNight: { [on(12)]: { goingCount: 1, bookedUserIds: [], myAnswer: 'out' } } } as unknown as EventData;
    const all = [events[1], jam];
    render(<EventsView eventFilter="ALL" setEventFilter={vi.fn()} eventSearch="" setEventSearch={vi.fn()} eventView="calendar" groupedEvents={[]} allEvents={all} rawEvents={all} onEventClick={vi.fn()} isAdmin monthPane={{ host }} />);
    expect(day('Matinee').textContent).toMatch(/Weekly rehearsal, You can't make it/);
    expect(day('Matinee').textContent).not.toMatch(/Matinee, You can't/);
  });
});
