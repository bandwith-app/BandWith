/**
 * Dec 20 feedback 87 (a failed first read showed "Nothing scheduled") and
 * 303 (after a failed read the saved copy showed with no word on its age).
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { EventsView } from '../EventsView';
import type { EventData } from '@/app/components/dashboard/EventCard';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);

const gig: EventData = {
  id: 1,
  eventId: 'e1',
  band_id: 'b1',
  title: 'Rooftop Session',
  status: 'confirmed',
  date: '2027-06-12',
  time: '20:00',
  location: 'Brooklyn Bowl, Brooklyn, NY',
  price: '0',
  members: [],
  color: 'gig',
};

const view = (props: { events: EventData[]; loadFailed?: boolean; staleSince?: number | null; onRetryLoad?: () => void }) => (
  <EventsView
    eventFilter="ALL"
    setEventFilter={() => {}}
    eventSearch=""
    setEventSearch={() => {}}
    eventView="list"
    groupedEvents={[]}
    allEvents={props.events}
    rawEvents={props.events}
    onEventClick={() => {}}
    isAdmin
    loadFailed={props.loadFailed}
    staleSince={props.staleSince}
    onRetryLoad={props.onRetryLoad}
  />
);

describe('Calendar when the events did not load', () => {
  it('87: no copy on the device: "Couldn’t load your calendar" with Try again, not "Nothing scheduled"', () => {
    const retry = vi.fn();
    render(view({ events: [], loadFailed: true, onRetryLoad: retry }));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t load your calendar');
    expect(screen.queryByText('Nothing scheduled')).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('87 (screens): the error comes first, above the month, said once', () => {
    render(view({ events: [], loadFailed: true, onRetryLoad: vi.fn() }));
    const alerts = screen.getAllByRole('alert').filter((a) => /Couldn’t load your calendar/.test(a.textContent ?? ''));
    const grid = screen.queryAllByRole('grid')[0] ?? screen.getByText(/Upcoming/i);
    expect(alerts.length).toBeGreaterThanOrEqual(1);
    // Before the month grid (or the list heading) in reading order: in view on a phone.
    expect(alerts[0].compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('87: the type filter counts nothing while the calendar isn’t loaded (no "0")', () => {
    render(view({ events: [], loadFailed: true, onRetryLoad: vi.fn() }));
    const open = () => fireEvent.click(within(screen.getAllByRole('group', { name: 'Filter by type' })[0]).getByRole('button'));
    open();
    const all = () => screen.getByRole('menuitemradio', { name: /All types/ });
    expect(all().textContent).not.toMatch(/0/);
    cleanup();
    render(view({ events: [gig], loadFailed: false }));
    open();
    expect(all().textContent).toMatch(/1/);
  });

  // App 2.0: a date on hold is read apart from the events, so it is no "saved copy" of them.
  it('only a date on hold came through: the calendar still says it couldn’t load, and shows the date', () => {
    const hold = { ...gig, id: 9, eventId: undefined, title: 'Possible gig', holdOf: { id: 'h1', bandId: 'b1', date: gig.date, answers: [] } } as unknown as EventData;
    render(view({ events: [hold], loadFailed: true, onRetryLoad: vi.fn() }));
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load your calendar');
    expect(document.querySelector('[data-bw-stale-copy]')).toBeNull();
    expect(screen.getByTestId('hold-row')).toBeTruthy();
  });

  it('303: a saved copy says how old it is, with Try again', () => {
    const retry = vi.fn();
    render(view({ events: [gig], loadFailed: true, staleSince: Date.now() - 26 * 3600 * 1000, onRetryLoad: retry }));
    const note = document.querySelector('[data-bw-stale-copy]') as HTMLElement;
    expect(note).toBeTruthy();
    expect(note.textContent).toMatch(/Couldn’t update\. Saved copy from/);
    fireEvent.click(within(note).getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  // Second walk, 2-A3: a new member, on no lineup yet, was told the band had nothing, with two dates planned.
  it('a member with no dates reads the truth: the band’s others are not here', () => {
    const onProposeRehearsal = vi.fn();
    render(React.cloneElement(view({ events: [] }), { isAdmin: false, onProposeRehearsal, bands: [{ id: 'b1', name: 'Velvet Static' }] }));
    expect(screen.getByText('No dates with you yet')).toBeTruthy();
    expect(screen.getByText('An admin adds you to each lineup. You’ll get a notification when they do.')).toBeTruthy();
    expect(screen.queryByText('Nothing scheduled')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Propose rehearsal' }));
    expect(onProposeRehearsal).toHaveBeenCalled();
  });

  it('a read that worked and found nothing still says "Nothing scheduled"', () => {
    render(view({ events: [] }));
    expect(screen.getByText('Nothing scheduled')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

// Hub review of 87: a tapped day after a failed read is unknown, not empty.
describe('Calendar day sheet when the events did not load', () => {
  it('says it couldn’t load, with Try again, never "Nothing scheduled yet"', async () => {
    const retry = vi.fn();
    render(
      <EventsView
        eventFilter="ALL"
        setEventFilter={() => {}}
        eventSearch=""
        setEventSearch={() => {}}
        eventView="calendar"
        groupedEvents={[]}
        allEvents={[]}
        rawEvents={[]}
        onEventClick={() => {}}
        onCreateEvent={() => {}}
        isAdmin
        loadFailed
        onRetryLoad={retry}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /, today$/ })[0]);
    expect(screen.queryByText(/Nothing scheduled yet/)).toBeNull();
    const alerts = await screen.findAllByText('Couldn’t load your calendar');
    expect(alerts.length).toBeGreaterThan(1);
  });
});

