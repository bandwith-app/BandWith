import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, cleanup } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { setLocalePref as setLocale } from '@/lib/i18n';
import { computePosture, updatePosture, SETTLE_MS } from '@/lib/posture';
import { setBandZones } from '@/lib/gigTiming';
import { BandDeskMode } from '../modes/BandDeskMode';

import { PlannerMode } from '../modes/PlannerMode';
import { FindADateMode } from '../modes/FindADateMode';

declare const process: { env: Record<string, string | undefined> };

// The Laptop-pose modes show times on the language's clock (Part U · U1.8):
// English "5 PM" / "6:30 PM", every other language "17:00".
const tabletop = () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  act(() => {
    updatePosture(
      computePosture({ viewport: { w: 669, h: 900 }, division: { x: 0, y: 440, w: 669, h: 20 }, hinge: 'half-open' }),
    );
  });
  act(() => {
    vi.advanceTimersByTime(SETTLE_MS);
  });
  vi.useRealTimers();
};

afterEach(() => {
  cleanup();
  act(() => {
    updatePosture(computePosture({ viewport: { w: 393, h: 852 } }));
  });
  setLocale('en');
});

const gig = { title: 'Rooftop Session', date: '2030-01-05', loadIn: '17:00', soundcheck: '18:30:00', start: '21:00' };

const poll = {
  id: 'p', band_id: 'b', created_by: 'u1', creator_role: 'admin' as const, title: 'Rehearsal', status: 'polling' as const,
  created_at: '', updated_at: '', total_members_count: 2,
  options: [
    { id: 'o1', poll_id: 'p', proposed_date: '2099-11-18', start_time: '19:00', end_time: '21:30', created_at: '', vote_count: 0, votes: [] },
  ],
};

describe('Laptop modes: times on the language clock', () => {
  it('Band desk poster: 12-hour in English, 24-hour otherwise', () => {
    setLocale('en');
    tabletop();
    render(<BandDeskMode nextGig={gig} isAdmin actionItems={[]} />);
    expect(screen.getByText('5 PM')).toBeInTheDocument();
    expect(screen.getByText('6:30 PM')).toBeInTheDocument();
    expect(screen.getByText('9 PM')).toBeInTheDocument();
    expect(screen.queryByText('17:00')).toBeNull();
    cleanup();
    setLocale('it');
    render(<BandDeskMode nextGig={gig} isAdmin actionItems={[]} />);
    expect(screen.getByText('17:00')).toBeInTheDocument();
    expect(screen.getByText('18:30')).toBeInTheDocument();
  });

  // Review of walk 11: its words went by the phone's day before the show had begun, and the end wasn't handed over.
  it('Band desk: past midnight on the phone, the gig of tonight there is "Today" until it ends', () => {
    const zone = process.env.TZ;
    process.env.TZ = 'Europe/Madrid';
    setBandZones([{ id: 'ny', time_zone: 'America/New_York' }]);
    try {
      setLocale('en');
      tabletop();
      vi.useFakeTimers({ toFake: ['Date'] });
      const tonight = { title: 'Pier Party', date: '2026-11-21', start: '22:00', end: '02:00', band: 'ny' };
      for (const [h, m, word] of [[0, 30, /· Today$/], [8, 0, /· Yesterday$/]] as const) {
        vi.setSystemTime(new Date(2026, 10, 22, h, m));
        render(<BandDeskMode nextGig={tonight} isAdmin actionItems={[]} />);
        expect(screen.getAllByText(word).length).toBeGreaterThan(0);
        cleanup();
      }
    } finally {
      vi.useRealTimers();
      setBandZones([]);
      process.env.TZ = zone;
    }
  });

  it('Planner agenda line', () => {
    setLocale('en');
    tabletop();
    render(
      <PlannerMode events={[{ id: '1', title: 'Club', date: '2026-11-07', kind: 'gig', time: '20:30' }]} isAdmin selectedDate="2026-11-07" />,
    );
    expect(screen.getByText(/8:30 PM/)).toBeInTheDocument();
    expect(screen.queryByText(/20:30/)).toBeNull();
  });

  it('Find a date: column times and ranges', () => {
    setLocale('en');
    tabletop();
    render(
      <FindADateMode
        poll={poll}
        members={[{ id: 'u1', name: 'Me' }, { id: 'u2', name: 'Bo' }]}
        currentUserId="u1"
        isAdmin
        onToggleVote={() => {}}
      />,
    );
    expect(screen.getAllByText(/7 PM/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/19:00/)).toBeNull();
  });
});

// Review M4 (180): the Planner's "Fees" added a gig saved in euros into the dollars, and its agenda
// row read "$2,100".
describe('Planner: one figure per currency', () => {
  it('Fees: the dollars, then the euros apart; the euro gig reads in euros', async () => {
    const { setActiveCurrency } = await import('@/lib/currency');
    setLocale('en');
    setActiveCurrency('USD', 'band-1', true);
    tabletop();
    render(
      <PlannerMode
        events={[
          { id: '1', title: 'Club', date: '2026-11-07', kind: 'gig', fee: 800, currency: 'USD' },
          { id: '2', title: 'Festival Lyon', date: '2026-11-14', kind: 'gig', fee: 2100, currency: 'EUR' },
        ]}
        isAdmin
        selectedDate="2026-11-14"
      />,
    );
    const fees = screen.getByText('$800 · €2,100');
    expect(fees).toBeInTheDocument();
    // Review L11: the multi-currency figure wraps (min-w-0 in its flex row, overflow-wrap anywhere).
    expect(fees.className).toContain('min-w-0');
    expect(fees.className).toContain('[overflow-wrap:anywhere]');
    expect(screen.getByText('€2,100')).toBeInTheDocument();
    expect(screen.queryByText('$2,900')).toBeNull();
  });
});

