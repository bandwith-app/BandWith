/**
 * Residencies (250): the list shows one card per residency (SeriesCard: its
 * days, its next night big and the two after it), opening the residency's
 * page; a night someone can't make with no sub yet shows on its own, as a gig
 * card with the small repeat mark.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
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

  it('one series card per residency (its next nights), other gigs as usual', async () => {
    problems.mockResolvedValue(new Set());
    const onOpen = vi.fn();
    renderList(onOpen);
    const card = screen.getByTestId('series-card');
    expect(card.textContent).toContain('Blue Note night 1');
    expect(card.textContent).toContain('Residency');
    expect(card.textContent).toMatch(/then /i);
    expect(screen.getAllByTestId('series-card')).toHaveLength(1);
    expect(screen.getByText('Saturday matinee')).toBeTruthy();
    for (const n of [2, 3, 4, 5]) expect(screen.queryByText(`Blue Note night ${n}`)).toBeNull();
    fireEvent.click(card);
    expect(onOpen).toHaveBeenCalledWith('s1');
    // No glyphs: the card draws the app's own repeat icon.
    expect(card.textContent).not.toMatch(/[↻↗]/);
    await waitFor(() => expect(problems).toHaveBeenCalledWith(nights.map((n) => n.eventId).sort()));
  });

  // Final total audit 12-18 #8: a cancelled night (shown as a draft before) is not the
  // residency's next date, has no card of its own and isn't drawn in the month.
  it('a cancelled night is neither its next date nor a card of its own', async () => {
    problems.mockResolvedValue(new Set());
    const off = { ...nights[0], status: 'DRAFT', cancelled: true } as EventData;
    const list = [off, ...nights.slice(1), other];
    const props = {
      eventFilter: 'ALL' as const, setEventFilter: () => {}, eventSearch: '', setEventSearch: () => {}, groupedEvents: [] as [string, EventData[]][],
      allEvents: list, rawEvents: list, onEventClick: () => {}, isAdmin: true, onOpenResidency: vi.fn(),
    };
    render(<EventsView {...props} eventView="list" />);
    const card = screen.getByTestId('series-card');
    expect(card.textContent).toContain('Blue Note night 2');
    expect(screen.queryByText('Blue Note night 1')).toBeNull();
    await waitFor(() => expect(problems).toHaveBeenCalledWith(nights.slice(1).map((n) => n.eventId).sort()));
  });

  // Sim gate 12-18 #3: the card showed one time for every night; the time it shows is the next
  // night's own, by its date.
  it('the time on the card is the next night\'s own, beside its date', async () => {
    problems.mockResolvedValue(new Set());
    const list = [{ ...nights[0], time: '20:00', endTime: '22:30' } as EventData, ...nights.slice(1), other];
    const props = {
      eventFilter: 'ALL' as const, setEventFilter: () => {}, eventSearch: '', setEventSearch: () => {}, groupedEvents: [] as [string, EventData[]][],
      allEvents: list, rawEvents: list, onEventClick: () => {}, isAdmin: true, onOpenResidency: vi.fn(),
    };
    render(<EventsView {...props} eventView="list" />);
    const card = screen.getByTestId('series-card');
    const next = within(card).getByTestId('series-next-time');
    expect(next.textContent).toMatch(/^8 PM\s?[–-]\s?10:30 PM$/);
    expect(card.textContent?.match(/PM/g)).toHaveLength(2);
    await waitFor(() => expect(problems).toHaveBeenCalled());
  });

  // Codex 12-18 F8: search built its own list from every event, so a cancelled night stayed among
  // the upcoming results (as a draft, with its time). It isn't upcoming there either.
  it('search: a cancelled night is not an upcoming result', async () => {
    problems.mockResolvedValue(new Set());
    const off = { ...nights[0], status: 'DRAFT', cancelled: true } as EventData;
    const list = [off, ...nights.slice(1), other];
    render(
      <EventsView
        eventFilter="ALL" setEventFilter={() => {}} eventSearch="Blue Note night" setEventSearch={() => {}} groupedEvents={[]}
        eventView="list" allEvents={list} rawEvents={list} onEventClick={() => {}} isAdmin onOpenResidency={vi.fn()}
      />,
    );
    act(() => {
      window.dispatchEvent(new Event('bw:open-event-search'));
    });
    const search = await screen.findByRole('dialog', { name: 'Search events' });
    expect(await within(search).findByText('Blue Note night 2')).toBeTruthy();
    expect(within(search).queryByText('Blue Note night 1')).toBeNull();
  });

  it('a night someone can’t make, with no deputy yet, shows on its own', async () => {
    problems.mockResolvedValue(new Set([nights[3].eventId]));
    renderList();
    expect(await screen.findByText('Blue Note night 4')).toBeTruthy();
    expect(screen.queryByText('Blue Note night 2')).toBeNull();
    expect(screen.getAllByTestId('series-card')).toHaveLength(1);
    expect(screen.getByTestId('series-card').textContent).toContain('Blue Note night 1');
    expect(document.querySelectorAll('[data-residency-mark]')).toHaveLength(1);
  });
});
