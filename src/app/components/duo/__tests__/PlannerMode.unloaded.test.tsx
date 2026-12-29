/**
 * Dec 20 feedback 87, Duo laptop pose: a calendar that could not be read is
 * never "Free · Nothing on this day" with 0 gigs and $0 fees.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen, cleanup } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { setLocalePref as setLocale } from '@/lib/i18n';
import { computePosture, updatePosture, SETTLE_MS } from '@/lib/posture';
import { PlannerMode, monthStats } from '../modes/PlannerMode';

const tabletop = () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  act(() => {
    updatePosture(computePosture({ viewport: { w: 669, h: 900 }, division: { x: 0, y: 440, w: 669, h: 20 }, hinge: 'half-open' }));
  });
  act(() => {
    vi.advanceTimersByTime(SETTLE_MS + 10);
  });
  vi.useRealTimers();
};

afterEach(() => {
  cleanup();
  act(() => {
    updatePosture(computePosture({ viewport: { w: 393, h: 852 } }));
  });
});

describe('Planner: events not read (87)', () => {
  it('shows the error in the agenda and no month counts', () => {
    setLocale('en');
    tabletop();
    render(<PlannerMode events={[]} isAdmin selectedDate="2026-11-07" unloaded={<p role="alert">Couldn’t load your calendar</p>} />);
    expect(screen.getByRole('alert').textContent).toBe('Couldn’t load your calendar');
    expect(screen.queryByText('Nothing on this day.')).toBeNull();
    expect(screen.queryByText(/Free weekends/i)).toBeNull();
    expect(screen.queryByText(/^Gigs$/i)).toBeNull();
  });

  it('read fine and empty: still "Nothing on this day" with its counts', () => {
    setLocale('en');
    tabletop();
    render(<PlannerMode events={[]} isAdmin selectedDate="2026-11-07" />);
    expect(screen.getByText('Nothing on this day.')).toBeTruthy();
    expect(screen.getByText(/Free weekends/i)).toBeTruthy();
  });
});

describe('Planner: a date I said no to', () => {
  it('is on its day, with no "Nothing on this day." over it', () => {
    setLocale('en');
    tabletop();
    render(<PlannerMode events={[]} isAdmin={false} selectedDate="2026-11-07" dayExtra={(d) => (d === '2026-11-07' ? <p>Hudson Valley Wedding</p> : null)} />);
    expect(screen.getByText('Hudson Valley Wedding')).toBeTruthy();
    expect(screen.queryByText('Nothing on this day.')).toBeNull();
  });
});

describe('Planner: Who’s free (109)', () => {
  it('is on the Deck and opens on the selected day; without a band to ask there is no button', () => {
    setLocale('en');
    tabletop();
    const onWhoIsFree = vi.fn();
    const { rerender } = render(<PlannerMode events={[]} isAdmin selectedDate="2026-11-07" onWhoIsFree={onWhoIsFree} />);
    fireEvent.click(screen.getByRole('button', { name: "Who's free" }));
    expect(onWhoIsFree).toHaveBeenCalledWith('2026-11-07');
    rerender(<PlannerMode events={[]} isAdmin selectedDate="2026-11-07" />);
    expect(screen.queryByRole('button', { name: "Who's free" })).toBeNull();
  });
});

// Eighth walk A4: "1 REHEARSALS".
describe('Planner: one of each is singular', () => {
  const ev = (id: string, kind: 'gig' | 'rehearsal') => ({ id, kind, date: '2026-11-07', title: id, time: '20:00' }) as never;
  it('says Gig, Rehearsal and Free weekend for one', () => {
    setLocale('en');
    tabletop();
    // Every weekend of November taken but the last.
    const busy = ['2026-11-07', '2026-11-14', '2026-11-21'].map((date, i) => ({ id: `b${i}`, kind: 'personal', date, title: 'x' }) as never);
    render(<PlannerMode events={[ev('g', 'gig'), ev('r', 'rehearsal'), ...busy]} isAdmin selectedDate="2026-11-07" />);
    for (const word of ['Gig', 'Rehearsal', 'Free weekend']) expect(screen.getByText(word)).toBeTruthy();
  });
});

// Tenth walk H2: the day's panel on a phone says it, the agenda here said only "7 PM · Blackbox Studios".
describe('Planner: one date of a weekly rehearsal I can’t make', () => {
  const jam = { id: 'r', title: 'Weekly rehearsal', kind: 'rehearsal' as const, time: '19:00', venue: 'Blackbox Studios' };
  it('is said on its row and in the name of its day, and is no rehearsal of mine', () => {
    setLocale('en');
    tabletop();
    render(<PlannerMode events={[{ ...jam, date: '2026-12-29', out: true }, { ...jam, id: 'r2', date: '2026-12-22' }]} isAdmin={false} selectedDate="2026-12-29" />);
    const row = screen.getByRole('button', { name: /Weekly rehearsal/ });
    expect(row.textContent).toContain("You can't make it · 7 PM · Blackbox Studios");
    expect(row.querySelector('.saturate-0')).toBeTruthy();
    expect(screen.getByRole('gridcell', { name: /December 29/ }).getAttribute('aria-label')).toContain("You can't make it");
    expect(screen.getByRole('gridcell', { name: /December 22/ }).getAttribute('aria-label')).not.toContain("You can't make it");
    expect(monthStats([{ ...jam, date: '2026-12-05', out: true }, { ...jam, id: 'r2', date: '2026-12-22' }], new Date(2026, 11, 1))).toMatchObject({ rehearsals: 1, freeWeekends: 4 });
  });
});
