/**
 * Residencies (250): the list shows one card per residency, its next night,
 * with a strip into the residency's page; a night someone can't make with no
 * deputy yet shows on its own. Every night carries the small ↻ mark.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import type { EventData } from '@/app/components/dashboard/EventCard';

const problems = vi.fn();
vi.mock('@/lib/services/residency', () => ({ residencyProblemNights: (ids: string[]) => problems(ids) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventsView } from '../EventsView';

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

let seq = 0;
const ev = (over: Partial<EventData>): EventData =>
  ({
    id: ++seq,
    eventId: `e${seq}`,
    band_id: 'b1',
    band_name: 'Hudson Line',
    status: 'CONFIRMED',
    time: '21:00',
    location: 'Blue Note, New York',
    venueName: 'Blue Note',
    price: '0',
    members: [],
    color: 'gig',
    ...over,
  }) as unknown as EventData;

const nights = [3, 4, 10, 11, 17].map((o, i) => ev({ title: `Blue Note night ${i + 1}`, date: day(o), seriesId: 's1' }));
const other = ev({ title: 'Saturday matinee', date: day(5), location: 'Brooklyn Bowl, Brooklyn', venueName: 'Brooklyn Bowl' });
const events = [...nights, other];

const renderList = (onOpenResidency = vi.fn()) =>
  render(
    <EventsView
      eventFilter="ALL"
      setEventFilter={() => {}}
      eventSearch=""
      setEventSearch={() => {}}
      eventView="list"
      groupedEvents={[]}
      allEvents={events}
      rawEvents={events}
      onEventClick={() => {}}
      isAdmin
      onOpenResidency={onOpenResidency}
    />,
  );

describe('EventsView · residencies', () => {
  afterEach(() => {
    cleanup();
    problems.mockReset();
  });

  it('one card per residency (its next night) with the strip, other gigs as usual', async () => {
    problems.mockResolvedValue(new Set());
    const onOpen = vi.fn();
    renderList(onOpen);
    expect(screen.getByText('Blue Note night 1')).toBeTruthy();
    expect(screen.getByText('Saturday matinee')).toBeTruthy();
    for (const n of [2, 3, 4, 5]) expect(screen.queryByText(`Blue Note night ${n}`)).toBeNull();
    const strip = screen.getByTestId('residency-strip');
    expect(strip.textContent).toMatch(/Residency · Blue Note · /);
    expect(strip.textContent).toMatch(/Then .* \+2 more/);
    fireEvent.click(strip);
    expect(onOpen).toHaveBeenCalledWith('s1');
    expect(document.querySelectorAll('[data-residency-mark]')).toHaveLength(1);
    await waitFor(() => expect(problems).toHaveBeenCalledWith(nights.map((n) => n.eventId).sort()));
  });

  it('a night someone can’t make, with no deputy yet, shows on its own', async () => {
    problems.mockResolvedValue(new Set([nights[3].eventId]));
    renderList();
    expect(await screen.findByText('Blue Note night 4')).toBeTruthy();
    expect(screen.getByText('Blue Note night 1')).toBeTruthy();
    expect(screen.queryByText('Blue Note night 2')).toBeNull();
    expect(screen.getAllByTestId('residency-strip')).toHaveLength(1);
    expect(document.querySelectorAll('[data-residency-mark]')).toHaveLength(2);
  });
});
