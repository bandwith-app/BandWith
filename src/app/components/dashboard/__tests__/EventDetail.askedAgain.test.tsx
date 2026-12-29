import { setLocalePref } from '@/lib/i18n';
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, act, within, waitFor, fireEvent } from '@testing-library/react';

// Eighth walk A5: asked again because the gig moved, what changed is on the page and in the question before
// the answer; never to somebody who was never in.
const mocks = vi.hoisted(() => ({ lineup: [] as unknown[], answers: vi.fn(), waiting: vi.fn(), reload: vi.fn(), send: vi.fn() }));
vi.mock('@/lib/services/remind', () => ({ fetchWaiting: mocks.waiting, sendReminder: mocks.send }));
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
  useEventMembers: () => ({ members: mocks.lineup, reload: mocks.reload, loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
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

const gig = { id: 1, eventId: 'evt-a', eventType: 'gig', band_id: 'band-1', title: 'Rooftop Session', status: 'CONFIRMED', date: '2099-12-12', time: '21:00', location: 'The Loft, Brooklyn', price: '2400', members: [], color: '#000' } as unknown as EventData;
const asked = (data: Record<string, unknown>) => ({ type: 'event_invite', created_at: '2026-12-01T10:00:00Z', data: { event_id: 'evt-a', reask: true, ...data } });
const base = { onClose: vi.fn(), isAdmin: false, currentUserId: 'u-1', onAccept: vi.fn(async () => {}), onDecline: vi.fn(async () => {}) };
beforeEach(() => {
  mocks.lineup = [];
  mocks.answers.mockResolvedValue({ data: [], error: null });
  mocks.waiting.mockReset().mockResolvedValue([]);
});
afterEach(cleanup);

describe('asked again for a moved gig', () => {
  it('a new time: the question and the page say the old one', () => {
    render(<EventDetail {...base} event={gig} userResponse="pending" notices={[asked({ old_date: '2099-12-12', old_time: '20:00' })]} />);
    expect(screen.getByTestId('answer-was').textContent).toBe('9 PM · Was 8 PM');
    expect(screen.getByTestId('gig-changed').textContent).toContain('Changed from 8 PM');
  });

  it('a new day: the old day', () => {
    render(<EventDetail {...base} event={gig} userResponse="pending" notices={[asked({ old_date: '2099-12-05', old_time: '21:00' })]} />);
    expect(screen.getByTestId('answer-was').textContent).toBe('Sat, Dec 12 · Was Sat, Dec 5');
  });

  it('never in, or back where it was: nothing', () => {
    const invite = { type: 'event_invite', created_at: '2026-12-01T10:00:00Z', data: { event_id: 'evt-a', old_time: '20:00' } };
    const { rerender } = render(<EventDetail {...base} event={gig} userResponse="pending" notices={[invite]} />);
    expect(screen.queryByTestId('answer-was')).toBeNull();
    expect(screen.queryByTestId('gig-changed')).toBeNull();
    rerender(<EventDetail {...base} event={gig} userResponse="pending" notices={[asked({ old_date: '2099-12-12', old_time: '21:00' })]} />);
    expect(screen.queryByTestId('answer-was')).toBeNull();
  });
});

// Tenth walk J2: Spanish said "Era el 20:30", the words for a date before a time.
describe('J2: "was" of a time alone, in Spanish', () => {
  afterEach(() => act(async () => { await setLocalePref('en'); }));
  it('on the answer card', async () => {
    await act(async () => { await setLocalePref('es'); });
    render(<EventDetail {...base} event={gig} userResponse="pending" notices={[asked({ old_date: '2099-12-12', old_time: '20:00' })]} />);
    expect(screen.getByTestId('answer-was').textContent).toContain('Antes: ');
    expect(screen.getByTestId('answer-was').textContent).not.toContain('Era el');
  });
});

// Tenth walk J4: a rehearsal with no place read "TBD · 2 h" in its studio cost: the placeholder taken as the room's name.
describe('J4: the studio cost of a rehearsal with no place', () => {
  it('says Room', () => {
    const rehearsal = { ...gig, status: 'REHEARSAL', title: 'Run-through', location: 'TBD', time: '19:00', endTime: '21:00', price: '0' } as unknown as EventData;
    render(<EventDetail {...base} isAdmin event={rehearsal} />);
    expect(document.body.textContent).toContain('Room · 2 h');
    expect(document.body.textContent).not.toContain('TBD · 2 h');
  });
});
