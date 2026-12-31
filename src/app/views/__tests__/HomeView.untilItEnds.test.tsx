/**
 * Dec 20 feedback, block 4 (E4).
 * 85: a gig stays on Home until it ends, not until midnight. A show 10 PM to
 *     1:30 AM is still Next up at 12:10 AM, with Live, and says until when.
 * 89: two events with the same title, day and time are two events: both show.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
const me = vi.hoisted(() => ({ admin: true }));
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: me.admin, selectedBand: { id: 'b1', name: 'Band' } }),
  useOptionalBand: () => ({ isAdmin: me.admin, selectedBand: { id: 'b1', name: 'Band' } }),
}));

import { HomeView } from '../HomeView';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  me.admin = true;
  vi.useRealTimers();
});

const renderHome = (upcomingEvents: unknown[], extra: Record<string, unknown> = {}) =>
  render(
    <HomeView
      selectedBand={{ id: 'b1', name: 'Band' } as any}
      expandedCard={null as any}
      setExpandedCard={() => {}}
      upcomingRehearsals={[]}
      isHidden={false}
      dashboardData={{ upcomingEvents, recentQuotes: [] } as any}
      isAdmin
      {...(extra as any)}
    />,
  );

const comingUpTitles = () =>
  Array.from(document.querySelectorAll('[data-testid="coming-up"] li')).map((li) => li.textContent || '');

describe('85: a gig stays on Home until it ends', () => {
  const gig = {
    id: 'g-rooftop',
    band_id: 'b1',
    title: 'Rooftop Session',
    event_type: 'gig',
    status: 'confirmed',
    event_date: '2099-03-01',
    start_time: '22:00',
    end_time: '01:30',
    venue_name: 'Aurora Rooftop',
  };
  const rehearsal = {
    id: 'r-weekly',
    band_id: 'b1',
    title: 'Weekly rehearsal',
    event_type: 'rehearsal',
    status: 'rehearsal',
    event_date: '2099-03-02',
    start_time: '19:00',
    end_time: '22:00',
  };

  it('at 12:10 AM the show that ends at 1:30 AM is still Next up, with Live and its end time', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 2, 0, 10));
    const onGoLive = vi.fn();
    renderHome([gig, rehearsal], { onGoLive });
    const next = screen.getByTestId('next-up');
    expect(next.getAttribute('aria-label')).toMatch(/Rooftop Session/);
    expect(within(next).getByRole('button', { name: /Live/ })).toBeTruthy();
    expect(within(next).getByText('Until 1:30 AM')).toBeTruthy();
    // The rehearsal comes after it.
    expect(comingUpTitles().join(' | ')).toMatch(/Weekly rehearsal/);
  });

  // Walk 12-R2: at 200% in German and Italian the first line of "Next up" was under the header.
  it('the first title goes up toward the header only with the text as drawn, never with the phone’s text enlarged', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 1, 18, 0));
    const lifted = () => !!screen.getByTestId('next-up').closest('.-mt-6');
    const { unmount } = renderHome([gig]);
    expect(lifted()).toBe(true);
    unmount();
    document.body.classList.add('bw-large-text');
    try {
      renderHome([gig]);
      expect(lifted()).toBe(false);
    } finally {
      document.body.classList.remove('bw-large-text');
    }
  });

  // Final review, Dec 26: what repeats was read by its first night.
  it('a weekly show begun weeks ago: last night’s until it ends, then the next one', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const weekly = { ...gig, event_date: '2099-02-08', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };
    vi.setSystemTime(new Date(2099, 2, 2, 0, 10));
    const { unmount } = renderHome([weekly]);
    expect(screen.getByTestId('next-up').getAttribute('data-date')).toBe('2099-03-01');
    unmount();
    vi.setSystemTime(new Date(2099, 2, 2, 4, 31));
    renderHome([weekly]);
    expect(screen.getByTestId('next-up').getAttribute('data-date')).toBe('2099-03-08');
  });

  it('Live asks for last night’s date, not next week’s', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 2, 0, 10));
    const onGoLive = vi.fn();
    renderHome([{ ...gig, event_date: '2099-02-08', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } }], { onGoLive });
    within(screen.getByTestId('next-up')).getByRole('button', { name: /Live/ }).click();
    expect(onGoLive).toHaveBeenCalledWith('g-rooftop', '2099-03-01');
  });

  // Walk 7, F1: its page keeps Live for three hours past the end, and so does Home.
  it('running late: still Next up, with Live, and no "Until" a time gone by', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 2, 1, 50));
    const onGoLive = vi.fn();
    renderHome([gig, rehearsal], { onGoLive });
    const next = screen.getByTestId('next-up');
    expect(next.getAttribute('aria-label')).toMatch(/Rooftop Session/);
    expect(within(next).getByRole('button', { name: /Live/ })).toBeTruthy();
    expect(within(next).queryByText(/^Until/)).toBeNull();
    expect(within(next).getAllByText('Yesterday').length).toBeGreaterThan(0);
  });

  it('a rehearsal running late keeps Rehearse, though its own times are over', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 3, 0, 30));
    renderHome([{ ...rehearsal, start_time: '21:00', end_time: '23:00' }], { onGoLive: vi.fn() });
    expect(within(screen.getByTestId('next-up')).getByRole('button', { name: /Rehearse/ })).toBeTruthy();
  });

  it('once the late hours are over it leaves Home', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 2, 4, 31));
    renderHome([gig, rehearsal]);
    expect(screen.getByTestId('next-up').getAttribute('aria-label')).toMatch(/Weekly rehearsal/);
  });

  it('a show that ended before midnight is gone the next day, three hours past its end', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 2, 2, 10));
    renderHome([{ ...gig, start_time: '20:00', end_time: '23:00' }, rehearsal]);
    expect(screen.getByTestId('next-up').getAttribute('aria-label')).toMatch(/Weekly rehearsal/);
  });
});

describe('who plays it has Live on Home all the day of the gig, as an admin does', () => {
  const tonight = { id: 'g-club', band_id: 'b1', title: 'Club night', event_type: 'gig', status: 'confirmed', event_date: '2099-03-01', load_in_time: '15:00', soundcheck_time: '16:30', start_time: '20:30', end_time: '23:30', venue_name: 'Blue Lantern' };
  it('in the morning, long before the soundcheck: the leader may have opened it already', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 1, 10, 0));
    me.admin = false;
    renderHome([tonight], { onGoLive: vi.fn() });
    expect(within(screen.getByTestId('next-up')).getByRole('button', { name: /Live/ })).toBeTruthy();
  });
});

describe('89: two events with the same title, day and time both show', () => {
  it('two "Private lesson" at 5 PM in two studios: two rows', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 1, 9, 0));
    const first = { id: 'g-a', band_id: 'b1', title: 'Private lesson', event_type: 'gig', status: 'confirmed', event_date: '2099-03-05', start_time: '17:00', venue_name: 'Studio A' };
    const second = { ...first, id: 'g-b', venue_name: 'Studio B' };
    const later = { id: 'g-c', band_id: 'b1', title: 'Club night', event_type: 'gig', status: 'confirmed', event_date: '2099-03-08', start_time: '22:00', venue_name: 'Blue Lantern' };
    renderHome([first, second, later]);
    const next = screen.getByTestId('next-up');
    const rows = comingUpTitles();
    const all = [next.textContent || '', ...rows];
    expect(all.filter((r) => /Private lesson/i.test(r))).toHaveLength(2);
    expect(all.some((r) => /Studio A/.test(r))).toBe(true);
    expect(all.some((r) => /Studio B/.test(r))).toBe(true);
    expect(rows.some((r) => /Club night/.test(r))).toBe(true);
  });

  it('the same event read twice (a repeating rehearsal and its date) is still one row', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 1, 9, 0));
    const reh = { id: 'r1', band_id: 'b1', title: 'Jam', event_type: 'rehearsal', status: 'rehearsal', event_date: '2099-03-03', start_time: '19:00' };
    renderHome([reh, { ...reh }]);
    const all = [screen.getByTestId('next-up').textContent || '', ...comingUpTitles()];
    expect(all.filter((r) => /Jam/.test(r))).toHaveLength(1);
  });
});
