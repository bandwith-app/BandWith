/**
 * Owner, 30 Nov: on Home every event showed in lime, while the calendar, the
 * event page and the rehearsal screens give each type its own colour. Part U
 * keeps lime for the one primary action and "your turn" only; an event keeps
 * its type's accent everywhere (same fix as P6 for the chat list).
 *
 * Home surfaces covered here: the Next up card, the Coming up rows and the
 * Duo Laptop pose Band desk poster.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, within } from '@testing-library/react';

vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Band' } }),
  useOptionalBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Band' } }),
}));
vi.mock('@/app/hooks/useGigReadiness', () => ({
  useGigReadiness: () => null,
}));

type DeskGig = { kind?: string; title?: string } | null;
const desk: DeskGig[] = [];
vi.mock('@/app/components/duo', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo')>()),
  BandDeskMode: ({ nextGig }: { nextGig: DeskGig }) => {
    desk.push(nextGig);
    return null;
  },
}));

import { HomeView } from '../HomeView';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  desk.length = 0;
});

const LIME_CLASS = /(^|\s)(bg-accent|bg-primary)(\s|$)/;

const renderHome = (upcomingEvents: any[], upcomingRehearsals: any[] = []) =>
  render(
    <HomeView
      selectedBand={{ id: 'b1', name: 'Band' } as any}
      expandedCard={null as any}
      setExpandedCard={() => {}}
      upcomingRehearsals={upcomingRehearsals}
      currentRehearsal={null}
      onRehearsalClick={() => {}}
      isHidden={false}
      dashboardData={{ upcomingEvents, recentQuotes: [] } as any}
      isAdmin
      currentUserId="u1"
      eventMembersMap={{}}
      onSelectEvent={() => {}}
    />,
  );

const gig = (id: string, date: string, extra: Record<string, unknown> = {}) => ({
  id,
  eventId: id,
  band_id: 'b1',
  title: `Gig ${id}`,
  event_type: 'gig',
  status: 'confirmed',
  event_date: date,
  date,
  start_time: '21:00',
  ...extra,
});
const rehearsal = (id: string, date: string, extra: Record<string, unknown> = {}) => ({
  id,
  eventId: id,
  band_id: 'b1',
  title: `Rehearsal ${id}`,
  event_type: 'rehearsal',
  status: 'confirmed',
  event_date: date,
  date,
  start_time: '19:00',
  ...extra,
});

const nextUp = () => screen.getByTestId('next-up');
const expectAccent = (el: HTMLElement, kind: string) => {
  expect(el.getAttribute('data-kind')).toBe(kind);
  expect(el.style.backgroundColor).toBe(`var(--accent-${kind})`);
  expect(el.style.color).toBe(`var(--accent-${kind}-fg)`);
  expect(el.className).not.toMatch(LIME_CLASS);
};

describe('Home: each event type keeps its own colour', () => {
  it('Next up, a rehearsal: rehearsal blue, not lime', () => {
    renderHome([rehearsal('r1', '2099-01-07'), gig('g1', '2099-01-09')]);
    expectAccent(nextUp(), 'rehearsal');
  });

  it('Next up, a gig: the gig accent (lime by token, not by the brand class)', () => {
    renderHome([gig('g1', '2099-01-07'), rehearsal('r1', '2099-01-09')]);
    expectAccent(nextUp(), 'gig');
  });

  it('Next up, a personal gig (no band): personal pink', () => {
    renderHome([gig('p1', '2099-01-07', { band_id: null })]);
    expectAccent(nextUp(), 'personal');
  });

  it('Next up, a rehearsal known only by its status (calendar item, no event_type): rehearsal', () => {
    renderHome([], [{ id: 7, eventId: 'r7', band_id: 'b1', title: 'Tuesday rehearsal', status: 'REHEARSAL', date: '2099-01-07', time: '19:00' }]);
    expectAccent(nextUp(), 'rehearsal');
  });

  it('Coming up: a status-only rehearsal gets the rehearsal bar, not the gig one', () => {
    renderHome(
      [gig('g1', '2099-01-05')],
      [{ id: 7, eventId: 'r7', band_id: 'b1', title: 'Tuesday rehearsal', status: 'REHEARSAL', date: '2099-01-07', time: '19:00' }],
    );
    const list = screen.getByTestId('coming-up');
    const row = within(list).getByText('Tuesday rehearsal').closest('button')!;
    const bar = row.querySelector('[data-kind]') as HTMLElement;
    expect(bar.getAttribute('data-kind')).toBe('rehearsal');
    expect(bar.className).toMatch(/bg-accent-rehearsal/);
  });

  it('Duo Band desk: a status-only rehearsal is a rehearsal', () => {
    renderHome([{ ...rehearsal('r1', '2099-01-07'), event_type: null, status: 'rehearsal' }]);
    expect(desk[desk.length - 1]?.kind).toBe('rehearsal');
  });

  it('Duo Band desk: a personal gig is personal, not a lime band gig', () => {
    renderHome([gig('p1', '2099-01-07', { band_id: null })]);
    expect(desk[desk.length - 1]?.kind).toBe('personal');
  });
});
