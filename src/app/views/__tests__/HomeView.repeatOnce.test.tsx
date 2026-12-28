/**
 * Codex #285 @ 6ab65eb9 M1: AuthenticatedApp already expands a repeating
 * rehearsal into its dates (`<id>-occ-<date>`) before Home gets them, and
 * Home expanded each of those dates again as if it started a new series.
 * A monthly series on Jan 31 then showed a phantom Mar 28 (Feb 28 + 1 month).
 * Home expands a series row once, never one of its dates.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Band' } }),
  useOptionalBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Band' } }),
}));

import { HomeView } from '../HomeView';
import { repeatDates } from '@/lib/recurrence';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const rule = { frequency: 'monthly', interval: 1, until: '2099-06-30' };
const series = {
  id: 'r1',
  title: 'Monthly Jam',
  event_type: 'rehearsal',
  status: 'rehearsal',
  event_date: '2099-01-31',
  start_time: '19:00',
  is_recurring: true,
  recurrence_rule: rule,
};
// What AuthenticatedApp's dashboard list hands Home: the series row and its dates.
const dates = repeatDates('2099-01-31', rule, new Date(2099, 5, 30), 24).map(ymd);
const upcomingEvents = [
  series,
  ...dates.map((d) => ({ ...series, id: `r1-occ-${d}`, eventId: 'r1', event_date: d, date: d })),
];

afterEach(cleanup);

/** The dates Home shows, in order: Next up's, then Coming up's rows. */
const shownDates = () =>
  [
    screen.queryByTestId('next-up')?.getAttribute('data-date'),
    ...Array.from(document.querySelectorAll('[data-testid="coming-up"] [data-date]')).map((el) => el.getAttribute('data-date')),
  ].filter(Boolean) as string[];

describe('Home: a repeating rehearsal is expanded once', () => {
  it('Jan 31 monthly: Jan 31, Feb 28, Mar 31 (no phantom Mar 28)', () => {
    expect(dates.slice(0, 2)).toEqual(['2099-02-28', '2099-03-31']);
    render(
      <HomeView
        selectedBand={{ id: 'b1', name: 'Band' } as any}
        expandedCard={null as any}
        setExpandedCard={() => {}}
        upcomingRehearsals={[]}
        isHidden={false}
        dashboardData={{ upcomingEvents, recentQuotes: [] } as any}
        isAdmin
      />,
    );
    // Owner request Dec 15: Home shows a series once, on its next date
    // (the Calendar's series card lists the dates after it).
    const days = shownDates();
    expect(days).toEqual(['2099-01-31']);
    expect(days).not.toContain('2099-03-28');
  });
});

// Round 12 NIT (HomeView:366): the id check only knew string ids. The dates
// AuthenticatedApp's upcomingRehearsals builds have a numeric id, and Home
// takes one in when its series row isn't in the list. It still carried the
// series rule, so Home expanded it again. Every expanded date is marked
// (`occurrence_of`) and Home never expands a marked row.
describe('Home: a marked date is never a new series', () => {
  it('a numeric-id date of a weekly series stays one row', () => {
    const weekly = { frequency: 'weekly', interval: 1, until: '2099-06-30' };
    const occurrence = {
      id: 424242,
      eventId: 'r2',
      occurrence_of: 'r2',
      title: 'Weekly Jam',
      status: 'REHEARSAL',
      eventType: 'rehearsal',
      date: '2099-02-07',
      time: '19:00',
      is_recurring: true,
      recurrence_rule: weekly,
    };
    render(
      <HomeView
        selectedBand={{ id: 'b1', name: 'Band' } as any}
        expandedCard={null as any}
        setExpandedCard={() => {}}
        upcomingRehearsals={[occurrence as any]}
        isHidden={false}
        dashboardData={{ upcomingEvents: [], recentQuotes: [] } as any}
        isAdmin
      />,
    );
    expect(shownDates()).toEqual(['2099-02-07']);
  });
});

// Owner request Dec 15: a weekly rehearsal with no end filled Next up and
// all of Coming up. Home shows only its next date; the gig after it still
// shows.
describe('Home: a series once, other events still shown', () => {
  it('weekly series + a gig: the series once, then the gig', () => {
    const weekly = { frequency: 'weekly', interval: 1 };
    const base = { id: 'r3', title: 'Tuesday Jam', event_type: 'rehearsal', status: 'rehearsal', event_date: '2099-03-03', start_time: '19:00', is_recurring: true, recurrence_rule: weekly };
    const occ = ['2099-03-10', '2099-03-17', '2099-03-24'].map((d) => ({ ...base, id: `r3-occ-${d}`, eventId: 'r3', occurrence_of: 'r3', event_date: d, date: d }));
    const gig = { id: 'g1', title: 'Spring Gala', event_type: 'gig', status: 'confirmed', event_date: '2099-03-20', start_time: '20:00' };
    render(
      <HomeView
        selectedBand={{ id: 'b1', name: 'Band' } as any}
        expandedCard={null as any}
        setExpandedCard={() => {}}
        upcomingRehearsals={[]}
        isHidden={false}
        dashboardData={{ upcomingEvents: [base, ...occ, gig], recentQuotes: [] } as any}
        isAdmin
      />,
    );
    expect(shownDates()).toEqual(['2099-03-03', '2099-03-20']);
  });
});

// 357: the night knows which date of its series it took the place of.
describe('Home: a night moved from another day', () => {
  const next = (night: object) => {
    render(
      <HomeView
        selectedBand={{ id: 'b1', name: 'Band' } as any}
        expandedCard={null as any}
        setExpandedCard={() => {}}
        upcomingRehearsals={[]}
        isHidden={false}
        dashboardData={{ upcomingEvents: [{ id: 'n1', title: 'Weekly Jam', event_type: 'rehearsal', status: 'confirmed', event_date: '2099-01-22', start_time: '19:00', parent_event_id: 'r2', ...night }], recentQuotes: [] } as any}
        isAdmin
      />,
    );
    return screen.getByTestId('next-up').textContent;
  };
  it('its card says so', () => expect(next({ moved_from: '2099-01-20' })).toMatch(/Moved from Tue, Jan 20/));
  it('not when it is back on its own day, nor when that isn\'t known', () => {
    expect(next({ moved_from: '2099-01-22' })).not.toMatch(/Moved/);
    cleanup();
    expect(next({})).not.toMatch(/Moved/);
  });
});
