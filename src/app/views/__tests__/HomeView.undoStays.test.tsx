/**
 * Tenth walk H1: "I can't, only Tue Dec 29" on Your turn. The row jumped under Jan 5 and out of sight, with
 * its Undo. While the answer can be taken back the row, and the date on the page, stay where they were.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: false, selectedBand: { id: 'b1', name: 'Band' } }),
  useOptionalBand: () => ({ isAdmin: false, selectedBand: { id: 'b1', name: 'Band' } }),
}));

import { HomeView } from '../HomeView';
import { ofNightKey } from '@/lib/oneNight';
import { giveAnswer, resetRowAnswers, sendAnswerNow, undoAnswer, useGivenAnswers } from '@/lib/rowAnswer';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const weekly = { title: 'Weekly Jam', event_type: 'rehearsal', status: 'rehearsal', start_time: '19:00', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 }, band_id: 'b1' };
const gig = { title: 'Blue Door', event_type: 'gig', status: 'confirmed', start_time: '20:00', band_id: 'b1', id: 'g1', eventId: 'g1', event_date: '2099-01-10', date: '2099-01-10' };
const upcomingEvents = [...['2099-01-07', '2099-01-14'].map((d) => ({ ...weekly, id: `r1-occ-${d}`, eventId: 'r1', occurrence_of: 'r1', event_date: d, date: d })), gig];

const saved = new Set<string>();
/** The lineups as the app hands them: a no is on its night from the tap (useNights). */
const Home = () => {
  const nights = [...new Set([...saved, ...Object.keys(useGivenAnswers()).map((id) => ofNightKey(id)!.night)])];
  const me = { name: 'Me', userId: 'u1', status: 'pending' };
  return (
    <HomeView
      selectedBand={{ id: 'b1', name: 'Band' } as any}
      expandedCard={null as any}
      setExpandedCard={() => {}}
      upcomingRehearsals={[]}
      isHidden={false}
      dashboardData={{ upcomingEvents, recentQuotes: [] } as any}
      isAdmin={false}
      currentUserId="u1"
      eventMembersMap={{ r1: [nights.length ? { ...me, cantNights: nights } : me], g1: [me] } as any}
      onAnswerEvent={() => {}}
    />
  );
};
/** Your turn from the top, each with its day, as read on the page. */
const rows = () => [...document.querySelectorAll('[data-testid="your-turn"]')][0]!.querySelectorAll('[data-turn="rsvp"]');
const turn = () => [...rows()].map((li) => (/Weekly Jam/.test(li.textContent ?? '') ? 'jam' : 'gig'));
const next = () => document.querySelector('[data-testid="next-up"]')?.getAttribute('data-date');

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => {
  cleanup();
  resetRowAnswers();
  saved.clear();
  vi.useRealTimers();
});

describe('a no to one night, while it can be undone', () => {
  it('the row stays first, on its day, and so does Next up; undone, nothing moved', () => {
    render(<Home />);
    const before = rows()[0].querySelector('[data-date-col], [role="img"]')?.outerHTML;
    expect(turn()).toEqual(['jam', 'gig']);
    expect(next()).toBe('2099-01-07');
    act(() => giveAnswer('r1@2099-01-07', 'no', async () => {}));
    expect(turn()).toEqual(['jam', 'gig']);
    expect(rows()[0].textContent).toContain("You can't make Jan 7");
    expect(rows()[0].textContent).toContain('Undo');
    expect(rows()[0].querySelector('[data-date-col], [role="img"]')?.outerHTML).toBe(before);
    expect(next()).toBe('2099-01-07');
    act(() => void undoAnswer('r1'));
    expect(turn()).toEqual(['jam', 'gig']);
  });

  it('sent, it moves: Next up is the next date, and what is still asked is asked on its next one', async () => {
    render(<Home />);
    act(() => giveAnswer('r1@2099-01-07', 'no', async () => void saved.add('2099-01-07')));
    await act(() => sendAnswerNow('r1@2099-01-07'));
    expect(turn()).toEqual(['gig']);
    expect(next()).toBe('2099-01-10');
    act(() => void vi.advanceTimersByTime(20_000));
    expect(turn()).toEqual(['gig', 'jam']);
    expect(rows()[1].textContent).toContain('14');
  });
});
