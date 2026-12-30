/**
 * Walk 11 on the gig page, on a phone and on a wide screen.
 * L2: COMPLETED is a word for what was on: not a gig called off, a quote, a possible gig or a draft.
 * L3: past midnight in Madrid a New York band's gig is still today's: no COMPLETED, no "Yesterday", Live in reach.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const layout = vi.hoisted(() => ({ rail: false, wide: false }));
vi.mock('@/lib/deviceRegions', async (orig) => ({ ...(await orig<object>()), useRailLayout: () => layout }));
vi.mock('@/lib/supabase', () => {
  const builder = (answer: unknown) => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          const p = Promise.resolve({ data: answer, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: (_t, prop) => (...a: unknown[]) => builder(prop === 'from' && a[0] === 'bands' ? { time_zone: 'America/New_York' } : null) }), isDemoMode: false };
});
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: true, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/memberCalendar', async (orig) => ({ ...(await orig<object>()), useEventCalendarToken: () => ({ token: null, loading: false, legacy: false }) }));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }) }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import { setBandZones } from '@/lib/gigTiming';
import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

declare const process: { env: Record<string, string | undefined> };
const zone = process.env.TZ;
beforeEach(() => {
  process.env.TZ = 'Europe/Madrid';
  setBandZones([{ id: 'band-1', time_zone: 'America/New_York' }]);
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  cleanup();
  setBandZones([]);
  vi.useRealTimers();
  layout.wide = false;
});
afterAll(() => {
  process.env.TZ = zone;
});

const ev = (extra: Partial<EventData> = {}): EventData => ({
  id: 1, eventId: '0b5f2c1e-7d3a-4c9b-8e21-5a6f7c8d9e02', eventType: 'gig', band_id: 'band-1', title: 'Rooftop Session', status: 'CONFIRMED',
  date: '2026-11-21', time: '20:30', endTime: '23:30', location: 'Aurora Rooftop, Brooklyn', price: '1800', members: [], color: '#000', ...extra,
});
const page = async (extra: Partial<EventData> = {}) => {
  render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev(extra)} onDelete={vi.fn()} />);
  await waitFor(() => expect(screen.getAllByText('Rooftop Session').length).toBeGreaterThan(0));
};

describe.each([['a phone', false], ['a wide screen', true]])('on %s', (_name, wide) => {
  beforeEach(() => {
    layout.wide = wide;
  });

  it('COMPLETED for a gig and a rehearsal that were on', async () => {
    vi.setSystemTime(new Date(2026, 10, 25, 12, 0));
    await page();
    expect(screen.getAllByText('COMPLETED').length).toBeGreaterThan(0);
    cleanup();
    await page({ status: 'REHEARSAL', eventType: 'rehearsal' });
    expect(screen.getAllByText('COMPLETED').length).toBeGreaterThan(0);
  });

  it.each([
    ['called off', { status: 'CANCELLED', cancelled: true }],
    ['a quote', { status: 'QUOTE' }],
    ['a draft', { status: 'DRAFT' }],
    ['a gig I was asked about and never booked for', { subOf: { asked: true } }],
  ])('not for %s', async (_what, extra) => {
    vi.setSystemTime(new Date(2026, 10, 25, 12, 0));
    await page(extra as Partial<EventData>);
    expect(screen.queryByText('COMPLETED')).toBeNull();
  });

  it('at 12:30 AM in Madrid it is still ahead; over in New York too, it is COMPLETED', async () => {
    vi.setSystemTime(new Date(2026, 10, 22, 0, 30));
    await page();
    expect(screen.queryByText('COMPLETED')).toBeNull();
    expect(screen.queryByText(/Yesterday/)).toBeNull();
    // Its day's card, by the band's clock: 6:30 PM there, the show at 8:30.
    expect(document.body.textContent).toContain('in 2 h');
    expect(screen.getByRole('button', { name: 'Open Live' })).toBeTruthy();
    cleanup();
    vi.setSystemTime(new Date(2026, 10, 22, 9, 30));
    await page();
    expect(screen.getAllByText('COMPLETED').length).toBeGreaterThan(0);
  });
});
