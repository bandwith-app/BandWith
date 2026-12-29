/**
 * Review of walk 11: what Home hands to "Your turn" and to the desk lost the night's hours and its band, so a date
 * to answer left Home while its night was still on. The phone is in Madrid, the band in New York.
 */
import React from 'react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ holds: [] as unknown[], desk: null as null | Record<string, unknown> }));
vi.mock('@/app/hooks/useDateHolds', async (orig) => ({
  ...(await orig<typeof import('@/app/hooks/useDateHolds')>()),
  useMyDateHolds: () => [h.holds, () => {}, null],
}));
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: false, selectedBand: { id: 'ny', name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => ({ isAdmin: false, selectedBand: { id: 'ny', name: 'Velvet Static' } }),
}));
vi.mock('@/app/components/duo', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo')>()),
  BandDeskMode: ({ nextGig }: { nextGig: Record<string, unknown> | null }) => ((h.desk = nextGig), null),
}));
vi.mock('@/app/hooks/usePayoutsDue', () => ({ usePayoutsStatus: () => ({ due: [], awaiting: [] }) }));

import { HomeView } from '../HomeView';
import { setBandZones } from '@/lib/gigTiming';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

declare const process: { env: Record<string, string | undefined> };
const zone = process.env.TZ;
beforeEach(() => {
  process.env.TZ = 'Europe/Madrid';
  h.desk = null;
  setBandZones([{ id: 'ny', time_zone: 'America/New_York' }, { id: 'madrid', time_zone: 'Europe/Madrid' }]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setBandZones([]);
});
afterAll(() => {
  process.env.TZ = zone;
});

const hold = (bandId: string, startTime: string, endTime: string | null) => ({
  eventId: 'e1', bandId, bandName: 'Night Owls', date: '2026-11-21', startTime, endTime, venueName: 'Pier 17', venueCity: 'New York', myAnswer: null, answeredAt: null,
});
const home = (day: number, hour: number, min: number, upcomingEvents: unknown[] = []) => {
  vi.setSystemTime(new Date(2026, 10, day, hour, min));
  const props = {
    selectedBand: { id: 'ny', name: 'Velvet Static' }, expandedCard: null, setExpandedCard: () => {}, upcomingRehearsals: [],
    isHidden: false, currentUserId: 'me', eventMembersMap: {}, onSelectEvent: () => {}, isAdmin: false, dashboardData: { upcomingEvents, recentQuotes: [] },
  };
  return render(<HomeView {...(props as unknown as React.ComponentProps<typeof HomeView>)} />);
};
const asked = () => /Night Owls/.test(screen.queryByTestId('your-turn')?.textContent ?? '');

describe('a date to keep free, not answered yet', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
  it.each([
    ['a New York band, 9 PM: at half past midnight in Madrid it is 6:30 PM there', hold('ny', '21:00', '23:30'), [22, 0, 30], [22, 6, 1]],
    ['with no end written, the same', hold('ny', '21:00', null), [22, 0, 30], [22, 6, 1]],
    ['the phone’s own zone, 10 PM to 2 AM: still on at half past midnight', hold('madrid', '22:00', '02:00'), [22, 0, 30], [22, 2, 1]],
  ] as const)('%s', (_name, h1, on, over) => {
    h.holds = [h1];
    home(on[0], on[1], on[2]);
    expect(asked()).toBe(true);
    cleanup();
    home(over[0], over[1], over[2]);
    expect(asked()).toBe(false);
  });
});

it('left open, the row goes by itself at the band’s midnight', async () => {
  vi.useFakeTimers();
  h.holds = [hold('ny', '21:00', '23:30')];
  home(22, 5, 58);
  expect(asked()).toBe(true);
  await act(async () => void (await vi.advanceTimersByTimeAsync(3 * 60_000)));
  expect(asked()).toBe(false);
});

it('the desk’s poster is given the end of the show', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  h.holds = [];
  home(21, 12, 0, [{ id: 'g', band_id: 'ny', title: 'Pier Party', event_type: 'gig', status: 'confirmed', event_date: '2026-11-21', start_time: '22:00', end_time: '02:00' }]);
  await waitFor(() => expect(h.desk).toMatchObject({ start: '22:00', end: '02:00', band: 'ny' }));
});
