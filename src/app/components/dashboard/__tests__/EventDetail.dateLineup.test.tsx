import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, within, waitFor, fireEvent } from '@testing-library/react';

// Dec 26: on a possible gig "Who's free" and the Lineup were two lists of the same people, from two
// places (the answers about the date, the lineup's own status), and could say two different things.
// One list: each person's word is their answer about the date.
const mocks = vi.hoisted(() => ({ lineup: [] as unknown[], answers: vi.fn() }));
vi.mock('@/lib/dateHolds', async (orig) => ({ ...(await orig<typeof import('@/lib/dateHolds')>()), fetchDateHoldAnswers: mocks.answers }));
const rows = vi.hoisted(() => ({
  'sl-a': [{ song: { title: 'Empire State of Mind', artist: 'Jay-Z', duration_seconds: 276, key: 'F#m' } }],
}));
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    let setlistId: string | undefined;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'eq') return (col: string, val: string) => ((col === 'setlist_id' && (setlistId = val)), b);
        if (prop === 'then') {
          const data = setlistId ? (rows as Record<string, unknown[]>)[setlistId] ?? [] : null;
          const p = Promise.resolve({ data, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => () => builder() }), isDemoMode: false };
});
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: mocks.lineup, loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const ev = (over: Partial<EventData> = {}): EventData => ({
  id: 1,
  eventId: 'evt-a',
  eventType: 'gig',
  band_id: 'band-1',
  title: 'Rooftop Session',
  status: 'CONFIRMED',
  date: '2099-12-12',
  time: '19:30',
  location: 'The Loft, Brooklyn',
  price: '2400',
  members: [],
  color: '#000',
  ...over,
});

const person = (userId: string, name: string, status: string) => ({ userId, name, initials: name.slice(0, 2).toUpperCase(), role: 'Bass', fee: 0, status });
const answer = (userId: string, name: string, a: 'free' | 'busy' | null, onLineup = true) => ({ userId, name, answer: a, answeredAt: null, onLineup });
beforeEach(() => {
  // As the server leaves it: an answer about the date never touches the lineup's status; a gig turned back keeps the old ones.
  mocks.lineup = [person('u-1', 'Leo M.', 'confirmed'), person('u-2', 'Marta C.', 'pending'), person('u-3', 'Lena P.', 'confirmed'), person('u-4', 'Jonah R.', 'confirmed')];
  mocks.answers.mockResolvedValue({
    data: [answer('u-2', 'Marta C.', 'free'), answer('u-3', 'Lena P.', 'busy'), answer('u-4', 'Jonah R.', null), answer('u-5', 'Nia B.', 'free', false), answer('u-6', 'Theo K.', null, false)],
    error: null,
  });
});
afterEach(cleanup);

const base = { onClose: vi.fn(), isAdmin: false, currentUserId: 'u-1', onAccept: vi.fn(async () => {}), onDecline: vi.fn(async () => {}) };

const possible = (over: Partial<EventData> = {}) => ev({ eventType: 'quote', status: 'QUOTE', ...over });
const open = (over: Partial<EventData> = {}) => render(<EventDetail {...base} isAdmin event={possible(over)} userResponse="accepted" />);
const lineup = () => screen.getByRole('region', { name: 'Lineup availability' });
const words = (box: HTMLElement) =>
  within(box).getAllByTestId('date-lineup-row').map((r) => [r.querySelector('[data-part="name"]')?.textContent, r.querySelector('[data-part="word"]')?.textContent ?? '']);

describe('A possible gig has one list of who is free', () => {
  it('the word of each person is their answer about the date; who is not on the lineup comes right after', async () => {
    open();
    await waitFor(() =>
      expect(words(lineup())).toEqual([
        ['Leo M.', 'FREE'], ['Marta C.', 'FREE'], ['Lena P.', "CAN'T"], ['Jonah R.', 'NO ANSWER'],
        ['Nia B.', 'FREE'], ['Theo K.', 'NO ANSWER'],
      ]),
    );
    expect(within(lineup()).getAllByText('Not on the lineup')).toHaveLength(2);
    expect(screen.queryByTestId('date-hold-answers')).toBeNull();
  });

  it('says how many are free, can\'t and have not answered, and what members see', async () => {
    open();
    await waitFor(() => expect(within(lineup()).getByText('Free (3)')).toBeTruthy());
    expect(within(lineup()).getByText("Can't (1)")).toBeTruthy();
    expect(within(lineup()).getByText('No answer yet (2)')).toBeTruthy();
    expect(within(lineup()).getByText('Members see only the day, time and place, and keep the date free until you confirm.')).toBeTruthy();
  });

  it('the answers not read: no word is made up, and it says so', async () => {
    mocks.answers.mockResolvedValue({ data: [], error: 'Failed to fetch' });
    open();
    await waitFor(() => expect(within(lineup()).getByText('Couldn’t load who’s free')).toBeTruthy());
    expect(words(lineup())).toEqual([['Leo M.', 'FREE'], ['Marta C.', ''], ['Lena P.', ''], ['Jonah R.', '']]);
  });

  it('no lineup: "Who\'s free" stays', async () => {
    mocks.lineup = [];
    open();
    expect(await screen.findByTestId('date-hold-answers')).toBeTruthy();
  });

  it('its sheet has the same people and words, with no sub to look for yet', async () => {
    open();
    await waitFor(() => expect(words(lineup())).toHaveLength(6));
    fireEvent.click(within(lineup()).getByRole('button', { name: 'Open availability details' }));
    const sheet = await screen.findByRole('dialog');
    expect(words(sheet)).toEqual(words(lineup()));
    expect(within(sheet).queryByRole('button', { name: /Find a sub/i })).toBeNull();
  });
});
