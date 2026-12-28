/**
 * B4 (walk of Dec 27): two on the same day. Next up was the one whose show starts first, and the load-in of the
 * other left Home. What the band has to be at first comes first; the other stays, with its time.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Band' } }),
  useOptionalBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Band' } }),
}));
import { HomeView } from '../HomeView';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const at = (h: number, m = 0) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2099, 2, 1, h, m));
};
const show = (upcomingEvents: unknown[]) =>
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
const next = () => screen.getByTestId('next-up').getAttribute('aria-label');
const rows = () => Array.from(document.querySelectorAll('[data-testid="coming-up"] li')).map((li) => (li.textContent || '').replace(/\u00a0/g, ' '));

const base = { band_id: 'b1', event_type: 'gig', status: 'confirmed', event_date: '2099-03-01' };
const rooftop = { ...base, id: 'g1', title: 'Rooftop Session', load_in_time: '17:00', soundcheck_time: '18:00', start_time: '21:00', end_time: '23:30' };
const later = { ...base, id: 'g2', title: 'Club set', start_time: '20:00', end_time: '20:45' };

describe('B4: two on the same day', () => {
  it('the one with the earlier load-in is Next up, the other is listed with its time', () => {
    at(9);
    show([later, rooftop]);
    expect(next()).toMatch(/Rooftop Session/);
    expect(rows()[0]).toMatch(/Club set.*8 PM/);
    cleanup();
    // With a fee at the end of the row, its time is in the line.
    show([{ ...later, fee: 900 }, rooftop]);
    expect(rows()[0]).toMatch(/8 PM.*\$900/);
    expect(rows()[0].match(/8 PM/g)).toHaveLength(1);
  });

  it('a rehearsal before the gig is first, and the gig says its load-in', () => {
    at(9);
    show([rooftop, { ...base, id: 'r1', title: 'Run-through', event_type: 'rehearsal', status: 'rehearsal', start_time: '11:00', end_time: '13:00' }]);
    expect(next()).toMatch(/Run-through/);
    expect(rows()[0]).toMatch(/Rooftop Session.*Load-in 5 PM/);
  });

  it('once the first has ended, the next one', () => {
    at(14);
    show([{ ...base, id: 'g3', title: 'Brunch', load_in_time: '09:00', start_time: '11:00', end_time: '13:00' }, rooftop]);
    expect(next()).toMatch(/Rooftop Session/);
  });

  it('another day’s row says no time of its own', () => {
    at(9);
    show([{ ...later, id: 'g0' }, { ...rooftop, event_date: '2099-03-02', fee: 900 }]);
    expect(rows()[0]).not.toMatch(/Load-in/);
  });
});
