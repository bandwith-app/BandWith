/** N2: a drawing error in Live, mid-song, replaced the whole app with "Something went wrong / Reload". */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ broken: 0, live: [] as { clientId: string; index: number; isLeader: boolean; select: (i: number) => void }[], channels: 0, removed: 0, sent: [] as unknown[], report: vi.fn() }));
vi.mock('../StageMode', () => ({
  StageMode: ({ live }: { live: (typeof h.live)[number] }) => {
    // Broken until it was reported this many times: React draws a failed screen more than once before it gives up.
    if (h.report.mock.calls.length < h.broken) throw new Error('a bad chart');
    h.live.push(live);
    return <div role="dialog" aria-label="Live">song {live.index + 1}</div>;
  },
}));
vi.mock('@/lib/crashReports', async (orig) => ({ ...(await orig<typeof import('@/lib/crashReports')>()), reportClientError: h.report }));
vi.mock('@/lib/supabase', () => {
  const songs = ['Harbor Lights', 'Valerie', 'Superstition'].map((title, i) => ({ id: `r${i + 1}`, song_id: `s${i + 1}`, set_number: 1, position: i + 1, song: { id: `s${i + 1}`, title } }));
  const builder = () => {
    let setlist = false;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'eq') return (col: string) => ((setlist ||= col === 'setlist_id'), b);
        if (prop === 'then') {
          const p = Promise.resolve({ data: setlist ? songs : null, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  const channel = () => {
    h.channels += 1;
    const c: any = {
      on: () => c, subscribe: (cb?: (s: string) => void) => (cb?.('SUBSCRIBED'), c), unsubscribe: () => Promise.resolve('ok'),
      track: () => Promise.resolve('ok'), untrack: () => Promise.resolve('ok'), presenceState: () => ({}), send: (m: unknown) => (h.sent.push(m), Promise.resolve('ok')),
    };
    return c;
  };
  return {
    supabase: new Proxy({}, { get: (_t, prop) => (prop === 'channel' ? channel : prop === 'removeChannel' ? () => ((h.removed += 1), Promise.resolve('ok')) : () => builder()) }),
    isDemoMode: false,
  };
});
vi.mock('@/lib/haptics', () => ({ haptic: new Proxy({}, { get: () => () => undefined }) }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 10_000 });
const gig = { id: 1, eventId: 'evt-a', eventType: 'gig', band_id: 'band-1', title: 'Rooftop Session', status: 'CONFIRMED', date: '2099-12-12', time: '19:30', location: 'The Loft, Brooklyn', price: '2400', members: [], color: '#000', setlistId: 'sl-a' } as unknown as EventData;
const last = () => h.live[h.live.length - 1];
const live = () => screen.queryByRole('dialog', { name: 'Live' });
const expected = (e: ErrorEvent) => e.preventDefault();
/** The leader goes to song 2, and Live fails `n` times. */
const crash = (n: number) => {
  act(() => {
    h.broken = n;
    last().select(1);
  });
};

beforeEach(async () => {
  window.addEventListener('error', expected);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={gig} startInStage />);
  await waitFor(() => expect(live()).toBeTruthy());
  await waitFor(() => expect(screen.queryAllByText('Harbor Lights').length).toBeGreaterThan(0));
});
afterEach(() => {
  h.broken = 0;
  cleanup();
  window.removeEventListener('error', expected);
  vi.restoreAllMocks();
  h.live.length = 0;
  h.report.mockClear();
  localStorage.clear();
});

describe('Live that breaks while the band plays', () => {
  it('opens again by itself on the same song; the band’s channel, the lead and what was sent are untouched', async () => {
    const was = last();
    const before = { channels: h.channels, removed: h.removed };
    crash(1);
    expect(h.report).toHaveBeenCalledWith('render', expect.any(Error));
    expect(live()).toHaveTextContent('song 2');
    expect(last()).toMatchObject({ clientId: was.clientId, isLeader: was.isLeader });
    expect({ channels: h.channels, removed: h.removed }).toEqual(before);
  });

  it('a screen that keeps failing: after two tries a calm card, and Reopen Live goes back to the song', async () => {
    crash(3);
    expect(live()).toBeNull();
    const card = screen.getByRole('alertdialog', { name: 'Live stopped on this screen' });
    expect(card).toBeTruthy();
    // As wide as Live on a tablet too: no bright calendar beside it, on a dark stage.
    expect(document.documentElement.hasAttribute('data-bw-live-v2')).toBe(true);
    expect(h.report).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole('button', { name: 'Reopen Live' }));
    expect(live()).toHaveTextContent('song 2');
  });

  it('Leave: the gig’s page, which was there all along', async () => {
    crash(3);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(live()).toBeNull();
    expect(screen.queryAllByText('Harbor Lights').length).toBeGreaterThan(0);
  });
});
