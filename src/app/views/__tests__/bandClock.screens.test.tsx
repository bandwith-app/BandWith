/** Walk 11, L3 on the screens: at 12:30 AM in Madrid, a New York band's gig of tonight, on a phone and on a wide screen. */
import React from 'react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { EventData } from '@/app/components/dashboard/EventCard';

const band = { id: 'b1', name: 'Velvet Static', time_zone: 'America/New_York' };
vi.mock('@/lib/BandContext', async (orig) => {
  const value = { isAdmin: true, selectedBand: { id: 'b1', name: 'Velvet Static' }, bands: [] };
  return { ...(await orig<object>()), useBand: () => value, useOptionalBand: () => value };
});
vi.mock('@/lib/services/residency', async (orig) => ({ ...(await orig<object>()), residencyProblemNights: async () => new Set() }));
vi.mock('@/app/hooks/usePastReceived', () => ({ paymentsKey: () => '', usePastReceived: () => ({ depositReceived: {}, otherReceived: {}, ownConfirmed: {}, ownClosed: {}, clientReceived: {} }) }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import { setBandZones } from '@/lib/gigTiming';
import { EventsView } from '../EventsView';
import { HomeView } from '../HomeView';
import { PastEventsView } from '../PastEventsView';

declare const process: { env: Record<string, string | undefined> };
const zone = process.env.TZ;
beforeEach(() => {
  process.env.TZ = 'Europe/Madrid';
  setBandZones([band]);
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 22, 0, 30) });
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  setBandZones([]);
  vi.useRealTimers();
});
afterAll(() => {
  process.env.TZ = zone;
});

const row = { id: 'g', band_id: 'b1', title: 'Harbor Gala', event_type: 'gig', status: 'confirmed', event_date: '2026-11-21', start_time: '20:30', end_time: '23:30', venue_name: 'Aurora Rooftop' };
const item = { id: 1, eventId: 'g', band_id: 'b1', title: 'Harbor Gala', status: 'CONFIRMED', date: '2026-11-21', time: '20:30', endTime: '23:30', location: '', price: '900', members: [], color: 'gig' } as unknown as EventData;
const later = { ...item, id: 2, eventId: 'l', title: 'Pier Party', date: '2026-11-28' } as EventData;

const home = (wide: boolean) => {
  const host = document.body.appendChild(document.createElement('div'));
  render(
    <HomeView
      selectedBand={band as any} expandedCard={null as any} setExpandedCard={() => {}} upcomingRehearsals={[]} isHidden={false}
      dashboardData={{ upcomingEvents: [row], recentQuotes: [] } as any} isAdmin onGoLive={vi.fn()}
      {...(wide ? { day: { host, changes: { list: () => [], unread: false, onOpen: vi.fn(), onRetry: vi.fn() }, lineups: () => 'read', nameOf: (m: { name: string }) => m.name, onRetryLineups: vi.fn(), onPersonalGig: vi.fn(), inView: true } } as any : {})}
    />,
  );
};
const calendar = (wide: boolean) =>
  render(
    <EventsView eventFilter="ALL" setEventFilter={() => {}} eventSearch="" setEventSearch={() => {}} eventView="calendar" groupedEvents={[]}
      allEvents={[item, later]} rawEvents={[item, later]} onEventClick={() => {}} currentUserId="me" isAdmin
      monthPane={wide ? { host: document.body.appendChild(document.createElement('div')) } : undefined} />,
  );

describe.each([['a phone', false], ['a wide screen', true]])('on %s', (_name, wide) => {
  it('Home has it as Today, with Live', () => {
    home(wide);
    const next = screen.getByTestId('next-up');
    expect(next.getAttribute('aria-label')).toMatch(/Harbor Gala/);
    expect(within(next).queryAllByText('Yesterday')).toEqual([]);
    expect(within(next).getAllByText('Today').length).toBeGreaterThan(0);
    expect(within(next).getByRole('button', { name: /Live/ })).toBeTruthy();
  });

  it('the Calendar lists it, as Today, and leaves it once it is over in New York', () => {
    const { unmount } = calendar(wide);
    expect(screen.getAllByText('Harbor Gala').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Today/).length).toBeGreaterThan(0);
    unmount();
    vi.setSystemTime(new Date(2026, 10, 22, 9, 0));
    calendar(wide);
    expect(screen.queryByText('Harbor Gala')).toBeNull();
  });
});

it('Past events doesn’t have it, nor "Client unpaid", until it is over in New York', () => {
  const { unmount } = render(<PastEventsView onClose={() => {}} allEvents={[item]} onEventClick={() => {}} isAdmin />);
  expect(screen.queryByText('Harbor Gala')).toBeNull();
  expect(screen.queryByText(/Client unpaid/i)).toBeNull();
  unmount();
  vi.setSystemTime(new Date(2026, 10, 22, 9, 0));
  render(<PastEventsView onClose={() => {}} allEvents={[item]} onEventClick={() => {}} isAdmin />);
  expect(screen.getByText('Harbor Gala')).toBeTruthy();
  expect(screen.getAllByText(/Client unpaid/i).length).toBeGreaterThan(0);
});

it('L5: a past gig with no fee never says "Client unpaid"; one with a fee does', () => {
  vi.setSystemTime(new Date(2026, 10, 25, 9, 0));
  render(<PastEventsView onClose={() => {}} allEvents={[{ ...item, price: '0' } as EventData]} onEventClick={() => {}} isAdmin />);
  expect(screen.getByText('Harbor Gala')).toBeTruthy();
  expect(screen.queryByText(/Client unpaid/i)).toBeNull();
});

describe('the Calendar’s search', () => {
  const search = (list: EventData[]) =>
    render(<EventsView eventFilter="ALL" setEventFilter={() => {}} eventSearch="harbor" setEventSearch={() => {}} eventView="calendar" groupedEvents={[]} allEvents={list} rawEvents={list} onEventClick={() => {}} currentUserId="me" isAdmin />);
  it('tonight’s gig is not "Past" there either; past with no fee, it isn’t "Not paid yet"', async () => {
    const { container, unmount } = search([{ ...item, paymentStatus: 'pending' } as EventData]);
    act(() => { window.dispatchEvent(new Event('bw:open-event-search')); });
    await waitFor(() => expect(document.body.textContent).toContain('Harbor Gala'));
    expect(container.ownerDocument.body.textContent).not.toMatch(/Past ·|Not paid yet/);
    unmount();
    vi.setSystemTime(new Date(2026, 10, 25, 9, 0));
    const paid = search([{ ...item, paymentStatus: 'pending' } as EventData]);
    act(() => { window.dispatchEvent(new Event('bw:open-event-search')); });
    await waitFor(() => expect(document.body.textContent).toContain('Past · Not paid yet'));
    paid.unmount();
    search([{ ...item, price: '0', paymentStatus: 'pending' } as EventData]);
    act(() => { window.dispatchEvent(new Event('bw:open-event-search')); });
    await waitFor(() => expect(document.body.textContent).toContain('Harbor Gala'));
    expect(document.body.textContent).not.toContain('Not paid yet');
  });
});
