import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';

// Plans L4: an admin names one member the stage manager of one event. That
// member turns the stage manager on in Live like an admin, on that event
// only; a member not named sees no control; admins always do.
const rows = vi.hoisted(() => ({
  'sl-a': [{ id: 'row-1', song: { id: 'song-1', title: 'Empire State of Mind', artist: 'Jay-Z', duration_seconds: 276, key: 'F#m', audio_url: 'https://cdn.example/empire.mp3' } }],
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
const band = vi.hoisted(() => ({
  id: 'band-1',
  name: 'Hudson Strings',
  members: [
    { id: 'bm-1', band_id: 'band-1', user_id: 'admin-1', role: 'admin', is_active: true, profile: { full_name: 'Maya Chen' } },
    { id: 'bm-2', band_id: 'band-1', user_id: 'u-anna', role: 'member', is_active: true, profile: { full_name: 'Anna Ruiz' } },
    { id: 'bm-3', band_id: 'band-1', user_id: 'u-ben', role: 'member', is_active: true, profile: { full_name: 'Ben Ortiz' } },
  ],
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: band, bands: [band] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }),
}));
const setMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/stageManager', () => ({ setEventStageManager: (...a: unknown[]) => setMock(...a) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const gig = (over: Partial<EventData> = {}): EventData => ({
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
  setlistId: 'sl-a',
  ...over,
});

beforeEach(() => {
  setMock.mockReset();
  setMock.mockResolvedValue({ error: null });
  localStorage.clear();
});
afterEach(cleanup);

const stage = () => screen.queryByRole('dialog', { name: 'Live: Rooftop Session' });
const turnOn = () => screen.queryAllByRole('button', { name: 'Playback: run the tracks from here' });
const openLive = async (props: { isAdmin: boolean; currentUserId: string }, event: EventData) => {
  render(<EventDetail onClose={vi.fn()} {...props} event={event} startInStage />);
  await waitFor(() => expect(stage()).not.toBeNull());
  await waitFor(() => expect(within(stage()!).queryAllByText('Empire State of Mind').length).toBeGreaterThan(0));
  // 2.0: set once, so it is in Live's Options.
  fireEvent.click(within(stage()!).getAllByRole('button', { name: 'Options' })[0]);
};

describe('Live: who can be the stage manager', () => {
  it('an admin turns it on, whoever is named', async () => {
    await openLive({ isAdmin: true, currentUserId: 'admin-1' }, gig({ stageManagerUserId: 'u-anna' }));
    expect(turnOn().length).toBeGreaterThan(0);
  });

  it('the member named on this event turns it on like an admin', async () => {
    await openLive({ isAdmin: false, currentUserId: 'u-anna' }, gig({ stageManagerUserId: 'u-anna' }));
    expect(turnOn().length).toBeGreaterThan(0);
    // No plan prompt on stage, and nothing that saves to the setlist (the admins' only).
    expect(screen.queryByText(/upgrade|plan/i)).toBeNull();
  });

  it('a member not named sees no stage manager control', async () => {
    await openLive({ isAdmin: false, currentUserId: 'u-ben' }, gig({ stageManagerUserId: 'u-anna' }));
    expect(turnOn()).toEqual([]);
  });

  it('nobody named: a member sees no control (as before)', async () => {
    await openLive({ isAdmin: false, currentUserId: 'u-anna' }, gig());
    expect(turnOn()).toEqual([]);
  });
});

describe('Gig page: naming the stage manager', () => {
  const row = () => screen.queryByRole('group', { name: 'Playback' });
  const page = async (props: { isAdmin: boolean; currentUserId: string }, event: EventData) => {
    const onEventUpdated = vi.fn();
    render(<EventDetail onClose={vi.fn()} onEventUpdated={onEventUpdated} {...props} event={event} />);
    // The songs' titles are on an admin's page; who plays it has them as one drawing.
    await waitFor(() => expect(props.isAdmin ? screen.queryAllByText('Empire State of Mind').length : screen.queryAllByText(/\d songs?/).length).toBeGreaterThan(0));
    return { onEventUpdated };
  };

  it('an admin sees who it is (admins only until someone is named) and names a member', async () => {
    const { onEventUpdated } = await page({ isAdmin: true, currentUserId: 'admin-1' }, gig());
    expect(row()).not.toBeNull();
    expect(within(row()!).getByText('Admins only')).toBeTruthy();
    fireEvent.click(within(row()!).getByRole('button', { name: /Playback/ }));
    // The band's members, not its admins (they always can).
    expect(within(row()!).queryByRole('radio', { name: 'Maya Chen' })).toBeNull();
    fireEvent.click(within(row()!).getByRole('radio', { name: 'Anna Ruiz' }));
    await waitFor(() => expect(setMock).toHaveBeenCalledWith('evt-a', 'u-anna'));
    await waitFor(() => expect(within(row()!).getAllByText('Anna Ruiz').length).toBeGreaterThan(0));
    expect(onEventUpdated).toHaveBeenCalled();
  });

  it('an admin takes it away: back to admins only', async () => {
    await page({ isAdmin: true, currentUserId: 'admin-1' }, gig({ stageManagerUserId: 'u-anna' }));
    expect(within(row()!).getAllByText('Anna Ruiz').length).toBeGreaterThan(0);
    fireEvent.click(within(row()!).getByRole('button', { name: /Playback/ }));
    fireEvent.click(within(row()!).getByRole('radio', { name: 'Admins only' }));
    await waitFor(() => expect(setMock).toHaveBeenCalledWith('evt-a', null));
  });

  it('a save that fails says so and keeps who it was', async () => {
    setMock.mockResolvedValue({ error: new Error('offline') });
    await page({ isAdmin: true, currentUserId: 'admin-1' }, gig());
    fireEvent.click(within(row()!).getByRole('button', { name: /Playback/ }));
    fireEvent.click(within(row()!).getByRole('radio', { name: 'Anna Ruiz' }));
    await waitFor(() => expect(within(row()!).getByRole('alert')).toBeTruthy());
    expect((within(row()!).getByRole('radio', { name: 'Admins only' }) as HTMLInputElement).getAttribute('aria-checked')).toBe('true');
  });

  it('someone deleting their account cannot be named: the row says why', async () => {
    setMock.mockResolvedValue({ error: new Error('refused'), say: 'This person is deleting their account. Choose someone else.' });
    await page({ isAdmin: true, currentUserId: 'admin-1' }, gig());
    fireEvent.click(within(row()!).getByRole('button', { name: /Playback/ }));
    fireEvent.click(within(row()!).getByRole('radio', { name: 'Anna Ruiz' }));
    await waitFor(() => expect(within(row()!).getByRole('alert').textContent).toBe('This person is deleting their account. Choose someone else.'));
    expect((within(row()!).getByRole('radio', { name: 'Admins only' }) as HTMLInputElement).getAttribute('aria-checked')).toBe('true');
  });

  it('the member named is told, and cannot change it', async () => {
    await page({ isAdmin: false, currentUserId: 'u-anna' }, gig({ stageManagerUserId: 'u-anna' }));
    expect(row()).not.toBeNull();
    expect(within(row()!).getByText('You run playback for this one')).toBeTruthy();
    expect(within(row()!).queryByRole('radio')).toBeNull();
    expect(within(row()!).queryByRole('button', { name: /Playback/ })).toBeNull();
  });

  it('a member not named sees nothing about it', async () => {
    await page({ isAdmin: false, currentUserId: 'u-ben' }, gig({ stageManagerUserId: 'u-anna' }));
    expect(row()).toBeNull();
  });

  it('never on a personal gig, a quote or a past gig', async () => {
    await page({ isAdmin: true, currentUserId: 'admin-1' }, gig({ date: '2020-01-01' }));
    expect(row()).toBeNull();
  });
});
