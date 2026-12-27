/** The calendar's search says "No matching events" only of a calendar that was read. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { EventsView } from '../EventsView';
import type { EventData } from '@/app/components/dashboard/EventCard';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
afterEach(cleanup);

const gig: EventData = { id: 1, eventId: 'e1', band_id: 'b1', title: 'Rooftop Session', status: 'confirmed', date: '2027-06-12', time: '20:00', location: 'Brooklyn Bowl, Brooklyn, NY', price: '0', members: [], color: 'gig' };
const hold = { ...gig, id: 2, eventId: undefined, title: 'Harbor hold', holdOf: { id: 'h1', bandId: 'b1', date: gig.date, title: 'Harbor hold', answers: [] } } as unknown as EventData;

const open = (events: EventData[], q: string, over: Partial<React.ComponentProps<typeof EventsView>> = {}) => {
  render(
    <EventsView eventFilter="ALL" setEventFilter={() => {}} eventSearch={q} setEventSearch={() => {}} eventView="list" groupedEvents={[]} allEvents={events} rawEvents={events} onEventClick={() => {}} isAdmin {...over} />,
  );
  act(() => void window.dispatchEvent(new Event('bw:open-event-search')));
  return within(screen.getByRole('dialog', { name: 'Search events' }));
};

describe('searching a calendar', () => {
  it('read, and nothing is called that', () => {
    expect(open([gig], 'zzz').getByText('No matching events')).toBeTruthy();
  });
  it('read, and there is nothing in it', () => {
    expect(open([], 'zzz').getByText('No matching events')).toBeTruthy();
  });
  it('still loading: not "no match", nor "0 results"', () => {
    const s = open([], 'zzz', { loading: true });
    expect(s.queryByText('No matching events')).toBeNull();
    expect(s.queryByText(/0 results/)).toBeNull();
  });
  it('couldn’t be read: says so, with Try again', () => {
    const onRetryLoad = vi.fn();
    const s = open([], 'zzz', { loadFailed: true, onRetryLoad });
    expect(s.queryByText('No matching events')).toBeNull();
    fireEvent.click(within(s.getByRole('alert')).getByRole('button', { name: 'Try again' }));
    expect(onRetryLoad).toHaveBeenCalledTimes(1);
  });
  it('only the dates on hold were read: what is found shows, with the word on the rest', () => {
    const s = open([hold], 'harbor', { loadFailed: true });
    expect(s.getByText('Harbor hold')).toBeTruthy();
    expect(s.getByRole('alert')).toHaveTextContent('Couldn’t load your calendar');
  });
  it('the copy kept here was searched: the result, and how old the copy is', () => {
    const s = open([gig], 'zzz', { loadFailed: true, staleSince: Date.now() - 3 * 3600_000 });
    expect(s.getByText('No matching events')).toBeTruthy();
    expect(s.getByText(/Couldn’t update|saved|Saved/)).toBeTruthy();
  });
});
